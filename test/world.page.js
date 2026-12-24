import * as THREE from 'three';
import { generateWorld } from '../src/core/worldgen.js'; import { Terrain, drawMap } from '../src/game/terrain.js';
window.T3 = THREE;
window.init = (seed, quality) => {
  const w = generateWorld(seed), scene = new THREE.Scene(), renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); renderer.setSize(1200, 700); document.body.append(renderer.domElement); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  scene.background = new THREE.Color('#b9ccd6'); scene.fog = new THREE.FogExp2('#b9ccd6', 0.0016); scene.add(new THREE.HemisphereLight('#cfe2f2', '#6b6248', 1.5));
  const sun = new THREE.DirectionalLight('#ffe2b8', 3.2); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 400 }); sun.shadow.normalBias = 0.12; sun.shadow.bias = -0.0004; scene.add(sun, sun.target);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: '#2b6473', transparent: true, opacity: 0.8 })); scene.add(sea);
  const cam = new THREE.PerspectiveCamera(60, 1200 / 700, 0.1, 4000), focus = new THREE.Vector3(w.start.x, w.start.y, w.start.z), ctx = { scene, camera: cam, renderer, world: w, focus, quality, time: 3, day: 0.4, wind: { dir: w.windDir, speed: 7 } }, t0 = performance.now(); ctx.terrain = new Terrain(ctx); window.ctx = ctx; const ms = performance.now() - t0;
  // Ansicht: Standpunkt, Blick, Fokus
  window.shot = (x, z, h, tx, tz, ty, fx = x, fz = z) => { const g = ctx.terrain.groundAt(x, z); focus.set(fx, ctx.terrain.groundAt(fx, fz), fz); cam.position.set(x, Math.max(g, 0) + h, z); cam.lookAt(tx, ty, tz); ctx.terrain.update(0.016); sun.target.position.copy(focus); sun.position.copy(focus).add(new THREE.Vector3(90, 85, 50)); renderer.render(scene, cam); return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; };
  window.map = l => { const c = document.createElement('canvas'); c.width = c.height = 700; drawMap(c, w, l, { player: w.start, boat: w.boatSpot, runes: w.runes, windDir: w.windDir }); return c.toDataURL(); };
  return { ms, stats: w.stats, start: w.start, pier: w.pier, boat: w.boatSpot, runes: ctx.terrain.runes.map(r => ({ x: r.x, y: r.y, z: r.z, dir: r.dir })), rivers: w.rivers.map(r => r.points[(r.points.length * 0.6) | 0].concat(r.points[r.points.length - 1])), spawns: w.enemySpawns };
};
