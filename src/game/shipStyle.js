// Aussehen eines Schiffs auf eine BoatView anwenden: Tuch, Holz, Galionsfigur, Götze, Laterne, Planken.
// Liest nur view.ctx.boat.style und die Befestigungspunkte view.mounts, view.shape; passt damit auf jeden Rumpf.
import * as THREE from 'three';
import { smooth } from '../core/noise.js';
import D from '../data/shipstyle.json';
import { PLANKS, cleanStyle, has, pick, styleKey } from '../core/shipstyle.js';
import { Build } from './boatView.js'; import { BANNER, GLOW, PARTS, buildPlanks } from './shipParts.js'; import { sailTexture } from './shipSail.js';

const colOf = (list, i) => new THREE.Color(D[list][i][1]), lum = (r, g, b) => r * 0.3 + g * 0.59 + b * 0.11;
const free = o => { o.removeFromParent(); o.traverse(q => { q.geometry?.dispose(); if (q.userData.eigen) { q.material.map?.dispose(); q.material.dispose(); } }); };

// Eckfarben: jede Gruppe behält ihre Schattierung und bekommt einen neuen Grundton
function repaint(mesh, tones) {
  const g = mesh.geometry, tag = g.userData.tag, C = g.attributes.color; if (!tag || !C) return; const old = g.userData.farben ||= Float32Array.from(C.array), sum = g.userData.mittel ||= (() => { const m = {}; for (let i = 0; i < tag.length; i++) if (tag[i]) { const q = m[tag[i]] ||= [0, 0]; q[0] += lum(old[i * 3], old[i * 3 + 1], old[i * 3 + 2]); q[1]++; } return m; })();
  if (!Object.keys(sum).length) return; for (let i = 0; i < tag.length; i++) { const t = tones[tag[i]]; if (!t) continue; const k = lum(old[i * 3], old[i * 3 + 1], old[i * 3 + 2]) / (sum[tag[i]][0] / sum[tag[i]][1]); C.setXYZ(i, t.r * k, t.g * k, t.b * k); } C.needsUpdate = true;
}

function glow(view, id, group) { // Flamme und Lichtschein; echtes Licht nur am eigenen Schiff
  const [x, y, z, r, h] = GLOW[id], own = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.userData.eigen = true; group.add(m); return m; };
  const fl = [[1, 1, '#ff7a22'], [0.62, 0.68, '#ffc04a'], [0.3, 0.4, '#fff1bd']].map(([a, b, c]) => { const m = own(new THREE.ConeGeometry(r * a, h * b, 6), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.88, depthWrite: false })); m.geometry.translate(0, h * b / 2, 0); m.position.set(x, y - 0.06, z); return m; });
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, '#ffb45ecc'); q.addColorStop(0.35, '#ff8a3a44'); q.addColorStop(1, '#ff7a2a00'); g.fillStyle = q; g.fillRect(0, 0, 64, 64);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true })); halo.userData.eigen = true; halo.position.set(x, y + 0.04, z); group.add(halo);
  const light = view.ctx.renderer ? new THREE.PointLight(0xff9a4c, 0, 15, 1.7) : null; if (light) { light.position.set(x, y + 0.25, z); group.add(light); } return { fl, halo, light };
}

export class ShipStyle {
  constructor(view) { this.view = view; this.key = ''; this.parts = {}; this.sig = {}; this.t = Math.random() * 9; }
  reset() { for (const k in this.parts) if (this.parts[k]) free(this.parts[k]); this.key = ''; this.last = null; this.parts = {}; this.sig = {}; this.glow = this.cloth = null; } // nach einem Schiffswechsel alles neu
  get style() { return this.view.ctx.boat.style; }
  part(id, sig, make) { if (this.sig[id] === sig) return; this.sig[id] = sig; if (this.parts[id]) free(this.parts[id]); this.parts[id] = make() || null; } // nur neu bauen, was sich ändert
  sync() { // billig: vergleicht erst das Objekt, dann den Schlüssel
    const s = this.style; if (this.key && s === this.last) return; this.last = s; const c = cleanStyle(s), k = styleKey(c); if (k !== this.key) { this.key = k; this.apply(c); }
  }
  apply(s) {
    const v = this.view, M = v.mounts, zier = pick(s, 'zier'), A = pick(s, 'tuchA'), B = pick(s, 'tuchB'), built = b => b.mesh(v.wood);
    const sails = v.sails || [{ mat: v.sailMat, size: v.sailSize }], tk = ['muster', 'tuchA', 'tuchB', 'zeichen', 'farbe'].map(f => s[f]).join();
    if (this.sig.tuch !== tk) { this.sig.tuch = tk; const old = new Set(); for (const { mat, size } of sails) { if (mat.map) old.add(mat.map); const t = sailTexture(s, size[0] / size[1]); mat.map = mat.emissiveMap = t; mat.needsUpdate = true; } for (const t of old) t.dispose(); const p = v.pennant?.material; if (p) { p.color.set(A); p.emissive?.set(A).multiplyScalar(0.3); } }
    const tones = { 1: colOf('holz', s.holz), 2: colOf('zier', s.zier), 3: colOf('tuch', s.tuchA), 4: colOf('tuch', s.tuchB) }; this.part('farbe', [s.holz, s.zier, s.tuchA, s.tuchB].join(), () => { v.group.traverse(o => { if (o.isMesh && o.geometry.userData.tag) repaint(o, tones); }); });
    for (const f of ['bug', 'heck', 'goetze', 'laterne']) if (M[f]) this.part(f, `${s[f]},${s.zier},${f === 'heck' && pick(s, f) === 'banner' ? tk : ''}`, () => {
      const id = pick(s, f); if (!id) return null; const g = new THREE.Group(), b = new Build(21); PARTS[f][id](b, zier); const k = Math.max(M[f].userData.size ?? 0.9, f === 'laterne' ? 0.62 : 0) / 0.9; g.scale.setScalar(k);
      if (f === 'goetze') { const m = M[f].position, up = Math.max(0, v.shape.sheerAt(m.z / v.shape.hl) - 0.16 - m.y); if (up > 0.08) { b.color(pick(s, 'holz') === '#cfc6b2' ? '#a97c4c' : '#6d4a2c', 0.05); b.beam([0, -up / k, 0], [0, -0.05, 0], 0.26, 0.26, 0.22, 0.22, [0, 0, 1]); b.beam([0, -0.07, 0], [0, -0.01, 0], 0.44, 0.44, 0.44, 0.44, [0, 0, 1]); g.position.y = up; } } // Sockel hebt ihn über die Bordkante
      g.add(built(b)); if (f === 'heck') g.rotation.y = Math.PI; M[f].add(g);
      if (f === 'laterne') this.glow = glow(v, id, g); if (id === 'banner') { const m = new THREE.Mesh(new THREE.PlaneGeometry(BANNER.w, BANNER.h, 6, 7), new THREE.MeshStandardMaterial({ map: sailTexture(s, BANNER.w / BANNER.h), roughness: 0.92, side: THREE.DoubleSide })); m.userData.eigen = true; m.castShadow = true; m.rotation.y = -Math.PI / 2; m.position.set(BANNER.x, BANNER.y - BANNER.h / 2, BANNER.z + BANNER.w / 2); g.add(m); this.cloth = m; m.userData.ruhe = Float32Array.from(m.geometry.attributes.position.array); } return g;
    });
    if (!s.laterne) this.glow = null; if (pick(s, 'heck') !== 'banner') this.cloth = null; if (v.stemHead) v.stemHead.visible = !s.bug; if (v.sternHead) v.sternHead.visible = !s.heck;
    this.part('planken', [s.planken, s.holz, has(s, 'schilde') ? [s.tuchA, s.tuchB] : ''].join(), () => {
      const ids = PLANKS.filter(p => has(s, p)); if (!ids.length) return null; const b = new Build(22), rd = v.ship?.look.rudder === 'seite' ? [v.rudder.position.z] : [], gaps = [...new Set((v.oars || []).map(o => o.base.z)), ...rd].map(z => [z - 0.3, z + 0.3]); // frei für Riemen und Seitenruder
      buildPlanks(b, v.shape, ids, { gaps, holz: pick(s, 'holz'), tuchA: A, tuchB: B }); const m = built(b); v.group.add(m); return m;
    });
  }
  update(dt) {
    this.sync(); this.t += dt; const t = this.t;
    if (this.cloth) { const p = this.cloth.geometry.attributes.position, q = this.cloth.userData.ruhe, w = Math.min(1, (this.view.ctx.boat.tel?.aw || 0) / 9); for (let i = 0; i < p.count; i++) { const dn = 0.5 - q[i * 3 + 1] / BANNER.h; p.setZ(i, dn * (0.02 + 0.1 * w) * Math.sin(t * (2 + 4 * w) + q[i * 3] * 7 - dn * 3) + dn * dn * 0.1 * w); } p.needsUpdate = true; this.cloth.geometry.computeVertexNormals(); }
    if (this.glow) { const { fl, halo, light } = this.glow, night = smooth(0.17, 0.27, Math.abs((this.view.ctx.day ?? 0.5) - 0.5)), f = 0.88 + 0.12 * Math.sin(t * 11) * Math.sin(t * 7.3); fl.forEach((m, i) => { m.scale.set(1 + 0.1 * Math.sin(t * 10 + i), f + 0.15 * Math.sin(t * 13 + i * 2), 1 + 0.1 * Math.cos(t * 9 + i)); }); halo.scale.setScalar((0.5 + 0.9 * night) * f); halo.material.opacity = 0.35 + 0.6 * night; if (light) light.intensity = 14 * night * f; }
  }
}
// Haken für BoatView: ctx.styleShip = styleShip
export function styleShip(view) {
  if (view.style) view.style.reset(); else { view.style = new ShipStyle(view); const up = view.update; view.update = function (dt) { up.call(this, dt); this.style.update(dt); }; } view.style.sync(); return view.style;
}
