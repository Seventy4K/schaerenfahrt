// Werft: Fenster zur Schiffswahl (J), Schiffswechsel und Liegeplätze. Alle Schiffe sind vorerst frei; `after` in ships.json ist der spätere Weg zum Freischalten.
import { SHIPS, hullOf, shipOf } from '../core/ships.js';
import { BoatView } from './boatView.js';
import { stemPoints } from './shipHull.js';
const $ = id => document.getElementById(id);
// Balken 0..1: Tempo, Höhe am Wind, Wendigkeit, Sturm. Gemessen mit test/ships.test.mjs
const BARS = [['Tempo', 'speed'], ['Gegen den Wind', 'upwind'], ['Wendigkeit', 'turn'], ['Sturm', 'storm']];

/** Liegeplatz am Steg: große Schiffe weiter draußen und weiter ab vom Steg */
export function berth(world, d) {
  const s = world.boatSpot, p = world.pier, fx = -Math.sin(s.heading), fz = -Math.cos(s.heading), rx = -fz, rz = fx, side = Math.sign((s.x - p.x1) * rx + (s.z - p.z1) * rz) || 1, a = (d.length - 6) * 0.42, b = side * (d.beam - 2.1) * 0.6;
  return { x: s.x + fx * a + rx * b, z: s.z + fz * a + rz * b, heading: s.heading };
}
/** Genug Wasser für dieses Schiff? */
export function floats(c, d, x, z, h) {
  const fx = -Math.sin(h), fz = -Math.cos(h); for (let i = -2; i <= 2; i++) for (const e of [-0.6, 0.6]) { const u = x + fx * i * d.length * 0.27 - fz * e * d.beam, v = z + fz * i * d.length * 0.27 + fx * e * d.beam; if (c.terrain.groundAt(u, v) > -d.draft - 0.55 || c.seaLife.L.solidNear(u, v, 0.8)) return false; } return true;
}

function sketch(cv, ship) { // Seitenansicht, alle im selben Maßstab
  const g = cv.getContext('2d'), H = hullOf(ship), L = ship.look, W = cv.width, k = W / 17.5, X = z => W / 2 + z * k, Y = y => cv.height - 34 - y * k, R = L.rig; g.clearRect(0, 0, W, cv.height); g.lineJoin = g.lineCap = 'round';
  const mz = L.mast.z, S = R.scale || 1; g.strokeStyle = '#a37b4c'; g.lineWidth = 5; g.beginPath(); g.moveTo(X(mz), Y(0.3)); g.lineTo(X(mz), Y(L.mast.h)); g.stroke();
  const quad = R.type === 'rah' ? [[-R.w / 2, R.foot], [R.w / 2, R.foot], [R.w / 2, R.top], [-R.w / 2, R.top]] : [[-0.42, 1], [2.42, 1.15], [1.95, 4.15], [-0.55, 3.2]].map(q => q.map(v => v * S)), at = (u, v) => { const [a, b, c, d] = quad, m = (p, q, f) => [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f], q = m(m(a, b, u), m(d, c, u), v); return [X(mz + q[0]), Y(q[1])]; }, col = R.colors || ['#8e3428', '#dbcba8'], n = R.panels || 7;
  for (let i = 0; i < n; i++) { g.fillStyle = col[i % 2 ? 0 : 1]; g.beginPath(); for (const [u, v] of [[i / n, 0], [(i + 1.03) / n, 0], [(i + 1.03) / n, 1], [i / n, 1]]) g.lineTo(...at(Math.min(1, u), v)); g.fill(); }
  g.beginPath(); for (let i = -20; i <= 20; i++) g.lineTo(X(i / 20 * H.hl), Y(H.sheerAt(i / 20))); for (let i = 20; i >= -20; i--) g.lineTo(X(i / 20 * H.hl), Y(H.keelAt(i / 20))); g.fillStyle = '#6b472c'; g.fill(); g.strokeStyle = '#b58a58'; g.lineWidth = 3; g.beginPath(); for (let i = -20; i <= 20; i++) g.lineTo(X(i / 20 * H.hl), Y(H.sheerAt(i / 20))); g.stroke();
  g.strokeStyle = '#8a5f3a'; g.lineWidth = 6; for (const p of [stemPoints(H, L.stem), L.stern === 'schlicht' ? stemPoints(H, 1.1, 'schlicht') : stemPoints(H, L.stem * 0.8, 'geschwungen')]) { g.beginPath(); for (const q of p) g.lineTo(X(q[2]), Y(q[1])); g.stroke(); }
  g.fillStyle = '#2f6a70b0'; g.fillRect(0, Y(0.12), W, cv.height);
}

export class Shipyard {
  // host: ctx(), toast, board(), leave(), bring(x, z), setGear(g), saved()
  constructor(host) {
    this.host = host; const el = $('yard'), byParent = k => SHIPS.filter(s => s.after === k); let html = '<h2>Werft</h2><p>Alle Schiffe sind zum Ausprobieren frei. Später schaltest du sie in dieser Reihenfolge frei.</p>';
    const card = s => `<button class="ship" data-ship="${s.id}"><canvas width="560" height="${s.id === 'jolle' ? 220 : 290}"></canvas><b>${s.name}</b><span>${s.text}</span><i>${BARS.map(([t, k]) => `<u>${t}</u><s style="--v:${s.look.bars[k]}"></s>`).join('')}</i></button>`;
    for (let row = byParent(null), n = 0; row.length; row = row.flatMap(s => byParent(s.id)), n++) html += (n ? `<p class="step">${row.length > 1 ? 'danach eines von beiden' : 'danach'}</p>` : '') + `<div class="ships">${row.map(card).join('')}</div>`;
    $('yardShips').innerHTML = html; for (const b of el.querySelectorAll('.ship')) { sketch(b.firstChild, shipOf(b.dataset.ship)); b.onclick = () => { this.choose(b.dataset.ship); b.blur(); }; }
  }
  mark() { const c = this.host.ctx(); if (c) for (const b of $('yard').querySelectorAll('.ship')) { const on = shipOf(b.dataset.ship).nr === c.boat.ship; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } }
  choose(id) {
    const c = this.host.ctx(), b = c.boat, p = c.player, d = shipOf(id), H = this.host, name = d.name; if (b.sunk) return; if (b.capsized) return H.toast('Richte erst dein Boot auf.'); if (p.mode === 'tot') return; const aboard = p.mode === 'boot', same = d.nr === b.ship, old = shipOf(b.ship), [x, , z] = b.pos, h = b.heading();
    if (!same && aboard) { H.setGear(0); p._detach(); p.gear(false); }
    if (!same) this.swap(d.nr);
    const near = Math.hypot(x - p.pos.x, z - p.pos.z) < 35, put = (x, z, h) => { b.place(x, z, h); b.moored = aboard ? null : { x, z, heading: h }; }, P = c.world.pier, atPier = P && Math.hypot(x - P.x1, z - P.z1) < 12, q = atPier ? berth(c.world, d) : { x, z, heading: h };
    let ok = true; if (near && floats(c, d, q.x, q.z, q.heading)) { if (!same) put(q.x, q.z, q.heading); }
    else { ok = H.bring(aboard ? x : p.pos.x, aboard ? z : p.pos.z) || H.bring(x, z); if (ok && aboard) b.moored = null; }
    if (!ok && !same) { this.swap(old.nr); put(x, z, h); }
    if (aboard && !same) H.board(); if (!ok) H.toast(!ok ? `Hier ist das Wasser zu flach für ${d.id === 'knorr' ? 'den' : d.id === 'langschiff' ? 'das' : 'die'} ${name}. Geh näher an tiefes Wasser.` : aboard ? `Du steuerst jetzt: ${name}.` : `${name} liegt in deiner Nähe im Wasser.`); H.saved(); this.mark();
  }
  swap(nr) { const c = this.host.ctx(); c.boat.setShip(nr); c.boatView.dispose(); c.boatView = new BoatView(c); }
}
