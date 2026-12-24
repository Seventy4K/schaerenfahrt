// Bewegungslabor: echte Player-Klasse auf leerem Boden, Bildfolgen als Kontaktbogen (siehe tools/anim.mjs)
import * as THREE from 'three';
import { Player } from '../src/game/player.js'; import { weaponStats, packGear } from '../src/core/gear.js'; import { dressGear } from '../src/game/weapons.js';
const CW = 230, CH = 270;
const canvas = document.createElement('canvas'); document.body.append(canvas);
const R = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }); R.shadowMap.enabled = true; R.setPixelRatio(1); R.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x9fb4bd); scene.add(new THREE.HemisphereLight(0xdfeaf2, 0x6b6350, 1.7));
const sun = new THREE.DirectionalLight(0xfff0d8, 2.6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 }); scene.add(sun, sun.target);
const grid = new THREE.GridHelper(400, 400, 0x55604a, 0x707b62); grid.position.y = 0.004; const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x7f8a6c })); floor.receiveShadow = true; scene.add(floor, grid);
const cam = new THREE.PerspectiveCamera(30, CW / CH, 0.1, 100);
let slope = 0, water = -99; const h = (x, z) => -z * slope;
function make(design) {
  const input = { down: new Set(), pressed: new Set(), mdx: 0, mdy: 0, wheel: 0, buttons: { left: false, right: false }, clicked: { left: false, right: false } };
  const l = Math.hypot(1, slope), ctx = { scene, camera: cam, input, time: 0, world: { heightAt: h, normalAt: () => [0, 1 / l, slope / l] }, wind: { speed: 5 }, ocean: { sample: (x, z, t, o) => (o.y = water, o) }, enemies: { list: [] } };
  const p = new Player(ctx, design); p.respawn(0, 0, 0); return { p, ctx, input };
}
const VIEWS = { seite: [6.2, 0.35, 0], hinten: [0.0, 1.1, 6.2], vorn: [-1.6, 0.5, -6], schraeg: [3.6, 1.2, 4.9], spiel: [0.9, 1.5, 4.4], gesicht: [-1.2, 0.15, -3.4], profil: [2.4, 0.2, -2.4], schild: [-3, 0.2, -2.5] };
let A = null, zoom = 1;
const tick = (dt = 1 / 120) => { const { p, ctx, input } = A; ctx.time += dt; p.update(dt); input.pressed.clear(); input.clicked.left = input.clicked.right = false; };
function cell(view, i, j, cols, rows) {
  const p = A.p.pos, v = VIEWS[view], y = A.p.mode === 'schwimmen' ? 1.3 : view === 'gesicht' || view === 'profil' ? 1.5 : 0.92; cam.position.set(p.x + v[0], p.y + y + v[1], p.z + v[2]); cam.lookAt(p.x, p.y + y, p.z); cam.zoom = (view === 'gesicht' || view === 'profil' ? 2 : 1) / zoom; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); sun.position.set(p.x + 3, p.y + 7, p.z + 2); sun.target.position.copy(p); sun.target.updateMatrixWorld();
  floor.position.set(Math.round(p.x), 0, Math.round(p.z)); R.setViewport(i * CW, (rows - 1 - j) * CH, CW, CH); R.setScissor(i * CW, (rows - 1 - j) * CH, CW, CH); R.setScissorTest(true); R.render(scene, cam);
}
// o: {design, keys, warm, frames, step (s je Bild), views, at:{t:[tasten|'links'|'rechts'|'los']}, slope, water, cycle:true = Bilder über genau einen Gangzyklus}
window.sheet = o => {
  if (A) { scene.remove(A.p.m.root, A.p.trail.mesh); } slope = o.slope || 0; water = o.water ?? -99; zoom = o.zoom || 1; floor.rotation.x = grid.rotation.x = Math.atan(slope); A = make(o.design || 0); const { p, input } = A;
  if (o.waffe) { A.ctx.loot = { weapon: weaponStats(o.waffe, 3), wear() {}, beforeSwing() {} }; dressGear(p.m, packGear(o.waffe, 3, 3)); }
  if (o.setup) new Function('p', 'ctx', o.setup)(p, A.ctx);
  const views = o.views || ['seite'], n = o.frames || 8; R.setSize(CW * n, CH * views.length); let t = 0; const ev = Object.entries(o.at || {}).map(([a, b]) => [+a, b]).sort((a, b) => a[0] - b[0]);
  const run = s => { for (let k = Math.round(s * 120); k-- > 0;) { while (ev.length && t >= ev[0][0] - 1e-6) for (const e of ev.shift()[1]) { if (e === 'links') input.clicked.left = true; else if (e === 'rechts') { input.clicked.right = true; input.buttons.right = true; } else if (e === 'los') input.buttons.right = false; else if (e[0] === '-') input.down.delete(e.slice(1)); else if (e[0] === '!') new Function('p', 'ctx', e.slice(1))(p, A.ctx); else { input.down.add(e); input.pressed.add(e); } } tick(); t += 1 / 120; } };
  for (const k of o.keys || []) input.down.add(k); run(o.warm ?? 1.5); let step = o.step || 0.05;
  if (o.cycle) { const f0 = p.phase; let d = 0, last = f0, c = 0; while (d < 1 && c < 400) { tick(); t += 1 / 120; d += (p.phase - last + 1) % 1; last = p.phase; c++; } step = c / 120 / n; }
  const P = []; for (let i = 0; i < n; i++) { views.forEach((v, j) => cell(v, i, j, n, views.length)); P.push(p.phase.toFixed(2)); run(step); } return { step, P, speed: p.speed, mode: p.mode };
};
// Messung über 2 s: Fußrutschen im Stand, größte Gelenkgeschwindigkeit, Beinüberstreckung
window.measure = o => {
  if (A) scene.remove(A.p.m.root, A.p.trail.mesh); slope = 0; water = -99; A = make(0); const { p, input } = A; for (const k of o.keys) input.down.add(k); for (let i = 0; i < 240; i++) tick();
  const w = new THREE.Vector3(), pr = [null, null], feet = [p.m.lL.foot, p.m.lR.foot], J = { hueft: p.m.lL.up, knie: p.m.lL.low, fuss: p.m.lL.foot, armO: p.m.aR.up, armU: p.m.aR.low, brust: p.m.chest, kopf: p.m.head }, q = {}, mx = {}; let slip = 0, sn = 0, minY = 9, hip = [9, -9], air = 0;
  for (let i = 0; i < 240; i++) { tick(); p.m.root.updateMatrixWorld(true); let low = 9; feet.forEach((f, k) => { w.set(0, -0.085, -0.06).applyMatrix4(f.matrixWorld); minY = Math.min(minY, w.y); low = Math.min(low, w.y); if (pr[k] && w.y < 0.02 && pr[k].y < 0.02) { slip += Math.hypot(w.x - pr[k].x, w.z - pr[k].z) * 120; sn++; } pr[k] = w.clone(); }); if (low > 0.03) air++; hip[0] = Math.min(hip[0], p.m.pelvis.position.y); hip[1] = Math.max(hip[1], p.m.pelvis.position.y); for (const k in J) { if (q[k]) mx[k] = Math.max(mx[k] || 0, q[k].angleTo(J[k].quaternion) * 120 * 57.3 | 0); q[k] = J[k].quaternion.clone(); } }
  return { speed: +p.speed.toFixed(2), rutsch: +(slip / sn).toFixed(2), minY: +minY.toFixed(3), hip: hip.map(x => +x.toFixed(3)), flug: +(air / 240).toFixed(2), gradProS: mx };
};
// Rucker: Änderung der Drehgeschwindigkeit je Bild (Grad) in einer Szene mit vielen Wechseln, 60 Bilder/s
const SZENE = { 0.3: ['KeyW'], 0.9: ['ShiftLeft'], 1.6: ['links'], 2.0: ['links'], 2.4: ['links'], 3.2: ['KeyC'], 3.62: ['links'], 4.2: ['KeyE'], 4.7: ['KeyQ'], 5.2: ['rechts'], 5.6: ['!p.parryT=p.t'], 6.1: ['los'], 6.4: ['Space'], 7.4: ['!p.hurtT=p.t'], 7.8: ['-KeyW', '-ShiftLeft'], 8.3: ['links'], 8.45: ['KeyC'], 9.2: ['rechts'], 9.5: ['los'], 9.8: ['KeyS'], 10.3: ['-KeyS'] };
window.jerk = (kind = 'axt') => {
  if (A) scene.remove(A.p.m.root, A.p.trail.mesh); slope = 0; water = -99; A = make(0); const { p, input, ctx } = A; if (kind !== 'axt') ctx.loot = { weapon: weaponStats(kind, 3), wear() {}, beforeSwing() {} };
  const m = p.m, J = { becken: m.pelvis, brust: m.chest, kopf: m.head, armR: m.aR.up, unterR: m.aR.low, handR: m.aR.hand, armL: m.aL.up, unterL: m.aL.low, beinL: m.lL.up, knieL: m.lL.low, beinR: m.lR.up, knieR: m.lR.low }, q = {}, w = {}, ev = Object.entries(SZENE).map(([a, b]) => [+a, b]).sort((a, b) => a[0] - b[0]), H = [], V = new THREE.Vector3(), Q = new THREE.Quaternion(); let sum = 0, n = 0;
  for (let i = 0; i < 660; i++) { const t = i / 60; while (ev.length && t >= ev[0][0]) for (const e of ev.shift()[1]) { if (e === 'links') input.clicked.left = true; else if (e === 'rechts') { input.clicked.right = input.buttons.right = true; } else if (e === 'los') input.buttons.right = false; else if (e[0] === '-') input.down.delete(e.slice(1)); else if (e[0] === '!') new Function('p', e.slice(1))(p); else { input.down.add(e); input.pressed.add(e); if (['KeyC', 'KeyE', 'KeyQ', 'Space'].includes(e)) input.down.delete(e); } } tick(1 / 60);
    for (const k in J) { const c = J[k].quaternion; if (q[k]) { Q.copy(c).multiply(q[k].clone().invert()); if (Q.w < 0) Q.set(-Q.x, -Q.y, -Q.z, -Q.w); const l = Math.hypot(Q.x, Q.y, Q.z), a = 2 * Math.atan2(l, Q.w) * 57.3, v = V.set(Q.x, Q.y, Q.z).multiplyScalar(l ? a / l : 0).clone(); if (w[k]) { const d = v.distanceTo(w[k]); H.push([d, k, +t.toFixed(2)]); sum += d * d; n++; } w[k] = v; } q[k] = c.clone(); } }
  H.sort((a, b) => b[0] - a[0]); return { mittel: +Math.sqrt(sum / n).toFixed(2), ueber20: H.filter(h => h[0] > 20).length, ueber40: H.filter(h => h[0] > 40).length, spitzen: H.slice(0, 8).map(h => `${h[2]}s ${h[1]} ${h[0] | 0}`) };
};
// Schutzzeit, Weg, Kosten und Pause eines Ausweichens: jedes 1/60 s ein Schlag
window.schutz = key => {
  const go = hit => { if (A) scene.remove(A.p.m.root, A.p.trail.mesh); slope = 0; water = -99; A = make(0); const { p, input } = A; for (let i = 0; i < 30; i++) tick(1 / 60); const x = p.pos.clone(), st = p.stamina; input.pressed.add(key); tick(1 / 60); const cost = st - p.stamina; let safe = 0, open = 0, dur = 1; for (let i = 0; i < 60; i++) { if (hit) { const h = p.hp; p.damage(1, { from: { x: p.pos.x, z: p.pos.z - 1 }, knock: 0 }); if (p.hp === h && !open) safe++; else open++; p.hp = 100; if (open) break; } tick(1 / 60); if (p.roll) dur++; } return { kosten: +cost.toFixed(1), weg: +p.pos.distanceTo(x).toFixed(2), schutz: +(safe / 60).toFixed(2), dauer: +(dur / 60).toFixed(2) }; };
  return { ...go(false), schutz: go(true).schutz };
};
window.next = v => { for (let k = 0; k < 4; k++) tick(); cell(v, 0, 0, 1, 1); };
window.ready = true;
