// Testbühne: flache Dummy-Welt, wird von combat.shoot.mjs im kopflosen Chrome gesteuert
import * as THREE from 'three';
import { Player } from '../src/game/player.js'; import { Enemies } from '../src/game/enemies.js'; import { Fx } from '../src/game/fx.js'; import { Audio } from '../src/game/audio.js';
import { generateWorld } from '../src/core/worldgen.js'; import { Terrain } from '../src/game/terrain.js'; import { BoatView } from '../src/game/boatView.js'; import { Boat } from '../src/core/boat.js'; import { Ocean } from '../src/core/ocean.js'; import { Wind } from '../src/core/wind.js';
Object.assign(window, { generateWorld, Terrain, BoatView, Boat, Ocean, Wind });
const q = window; q.THREE = THREE;
q.setup = (w, h, { spawns = [], ground = () => 0, sea = -99 } = {}) => {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); renderer.setSize(w, h); renderer.shadowMap.enabled = true; renderer.toneMapping = THREE.ACESFilmicToneMapping; document.body.style.margin = 0; document.body.replaceChildren(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xa9bcc4); scene.fog = new THREE.FogExp2(0xa9bcc4, 0.006); const camera = new THREE.PerspectiveCamera(60, w / h, 0.05, 500);
  scene.add(new THREE.HemisphereLight(0xcfe0ea, 0x6a6a4c, 1.5)); const sun = new THREE.DirectionalLight(0xffe2b8, 2.6); sun.position.set(6, 9, -5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 }); sun.shadow.normalBias = 0.03; scene.add(sun);
  const g = new THREE.PlaneGeometry(80, 80, 80, 80); g.rotateX(-Math.PI / 2); for (let i = 0, p = g.attributes.position; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i))); g.computeVertexNormals(); const floor = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x74804c, roughness: 1 })); floor.receiveShadow = true; scene.add(floor); const grid = new THREE.GridHelper(80, 80, 0x4c5633, 0x606b3f); grid.position.y = 0.004; scene.add(grid);
  if (sea > -50) { const s = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: 0x2f5d6b, transparent: true, opacity: 0.6 })); s.rotation.x = -Math.PI / 2; s.position.y = sea; scene.add(s); }
  const input = { down: new Set(), pressed: new Set(), mdx: 0, mdy: 0, wheel: 0, buttons: { left: false, right: false }, clicked: { left: false, right: false } };
  const n = (x, z) => { const e = 0.5, dx = (ground(x + e, z) - ground(x - e, z)), dz = (ground(x, z + e) - ground(x, z - e)), l = Math.hypot(dx, 1, dz); return [-dx / l, 1 / l, -dz / l]; };
  const ctx = q.ctx = { scene, camera, renderer, input, time: 0, day: 0.5, quality: 'hoch', wind: { speed: 6 }, ocean: { height: 0.5, sample: (x, z, t, o) => (o.y = sea, o) }, world: { heightAt: ground, normalAt: n, forestAt: () => 1, enemySpawns: spawns }, terrain: { groundAt: ground, collide: (x, z) => [x, z], hitTree: () => null } };
  ctx.fx = new Fx(ctx); let clock = 0; ctx.fx.now = () => clock; q.tickClock = d => clock += d * 1000; ctx.audio = new Audio(ctx); ctx.log = []; const pl = ctx.audio.play.bind(ctx.audio); ctx.audio.play = (n, o) => { ctx.log.push([+ctx.time.toFixed(2), n]); pl(n, o); };
  ctx.player = new Player(ctx); ctx.enemies = new Enemies(ctx); ctx.player.respawn(0, 0, 0); return ctx;
};
q.step = (dt = 1 / 60) => { const c = q.ctx; q.tickClock(dt); const s = dt * c.fx.hitScale; c.time += s; c.player.update(s); c.enemies.update(s); c.player.updateCamera(s); c.fx.update(s); c.audio.update(dt); c.input.pressed.clear(); c.input.clicked.left = c.input.clicked.right = false; c.input.mdx = c.input.mdy = 0; };
q.run = s => { for (let i = 0; i < Math.round(s * 60); i++) q.step(); };
q.view = (yaw, d = 3.1, h = 1.3, ty = 0.95, p = null) => { const c = q.ctx, P = p || c.player.pos; c.camera.fov = 38; c.camera.updateProjectionMatrix(); c.camera.position.set(P.x + Math.sin(yaw) * d, P.y + h, P.z + Math.cos(yaw) * d); c.camera.lookAt(P.x, P.y + ty, P.z); c.camera.updateMatrixWorld(); };
q.shot = (label = '') => { const c = q.ctx; c.player.m.root.visible = true; c.renderer.render(c.scene, c.camera); const a = document.createElement('canvas'); a.width = c.renderer.domElement.width; a.height = c.renderer.domElement.height; const g = a.getContext('2d'); g.drawImage(c.renderer.domElement, 0, 0); g.fillStyle = '#111'; g.font = '15px sans-serif'; g.fillText(label, 6, 17); return a; };
q.sheet = (cs, cols) => { const w = cs[0].width, h = cs[0].height, a = document.createElement('canvas'); a.width = w * cols; a.height = h * Math.ceil(cs.length / cols); const g = a.getContext('2d'); cs.forEach((c, i) => g.drawImage(c, (i % cols) * w, (i / cols | 0) * h)); return a.toDataURL('image/png'); };
q.ready = true;
