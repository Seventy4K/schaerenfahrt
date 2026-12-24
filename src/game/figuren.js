// Feste Figurendesigns. 0 = Wanderer (rotes Haar, blaue Tunika, roter Umhang), 1 = Hüter (Helm, dunkler Bart, ockerfarbene Tunika, heller Umhang).
// Beide teilen Skelett und Bewegungen aus player.js, hier stehen nur Farben, Körperbau und die abweichenden Teile.
import * as THREE from 'three';
import { bake, ball, cyl } from './player.js';
export const FIGUREN = [
  { name: 'Wanderer', bau: 1, schulter: 0.215, farben: {} },
  { name: 'Hüter', bau: 1.14, schulter: 0.232, farben: { tunika: 0xb07a2a, saum: 0x33443a, hose: 0x3b3d42, wickel: 0x70675a, stiefel: 0x33271f, leder: 0x4b3222, haut: 0xcf9870, haar: 0x6e4a2c, haar2: 0x8a6139, fell: 0x4a3b30, fell2: 0x64513f, umhang: 0xcfc6ad, umhang2: 0x3f5b4c, umhang3: 0x2c3d34, eisen: 0x9aa3a8, messing: 0xc79a4b } },
];
export const design = n => FIGUREN[((n | 0) % FIGUREN.length + FIGUREN.length) % FIGUREN.length];
const TAU = Math.PI * 2, V = p => new THREE.Vector3(...p);

// Kopf des Hüters: Brillenhelm mit Kettengeflecht, Vollbart mit zwei Zöpfen. Liefert die Gruppe, die beim Laufen nachschwingt.
export function hueterKopf(head, mesh, mat, metal, C) {
  const E = 0x7f898f, E2 = 0x5d666c;
  const dome = new THREE.SphereGeometry(0.135, 14, 6, 0, TAU, 0, Math.PI / 2);
  mesh(head, [[dome, E, [0, 0.152, 0.004], [0, 0, 0], [0.94, 1.06, 1.02]], [cyl(0.139, 0.139, 0.03, 14), E2, [0, 0.155, 0.004], [0, 0, 0], [0.94, 1, 1.02]], [new THREE.TorusGeometry(0.139, 0.011, 4, 12, Math.PI), C.messing, [0, 0.152, 0.004], [0, Math.PI / 2, 0], [1.02, 1.05, 1]], [new THREE.ConeGeometry(0.017, 0.04, 6), C.messing, [0, 0.312, 0.004]],
    [new THREE.BoxGeometry(0.024, 0.085, 0.014), E2, [0, 0.112, -0.137], [0.12, 0, 0]], ...[-1, 1].flatMap(s => [[new THREE.TorusGeometry(0.032, 0.0085, 4, 10, Math.PI), E2, [s * 0.042, 0.137, -0.121], [0, s * -0.32, Math.PI]], [new THREE.BoxGeometry(0.02, 0.075, 0.055), E2, [s * 0.122, 0.095, -0.035], [0, s * 0.12, s * -0.08]]])], metal, 0.05);
  { const n = [], g = r => { const q = new THREE.CylinderGeometry(r, r + 0.014, 0.034, 11, 1, true, -1.75, 3.5); return q; }; for (let i = 0; i < 5; i++) n.push([g(0.128 + i * 0.007), i % 2 ? 0x555d62 : 0x6d767b, [0, 0.128 - i * 0.031, 0.004]]); const m = mesh(head, n, metal, 0.12); m.material = metal.clone(); m.material.side = THREE.DoubleSide; m.material.userData.eigen = true; }
  const h = []; for (let r = 0; r < 4; r++) for (let i = 0; i < 9 - r; i++) { const u = (i / (8 - r) - 0.5) * 2, a = u * (1.25 - r * 0.2), R = 0.098 - r * 0.004; h.push([new THREE.ConeGeometry(0.03, 0.1, 5), (i + r) % 2 ? C.haar : C.haar2, [Math.sin(a) * R, 0.04 - r * 0.036 + Math.abs(u) * 0.034, -Math.cos(a) * R - 0.004 - r * 0.012], [Math.PI + 0.22, a * -0.5, u * -0.25]]); }
  for (const s of [-1, 1]) h.push([ball(0.022, 0), C.haar2, [s * 0.026, 0.083, -0.112], [0.3, 0, s * 0.5], [1.55, 0.7, 0.8]]); mesh(head, h, mat, 0.14);
  const bart = new THREE.Group(); bart.position.set(0, -0.075, -0.15); head.add(bart); const b = []; for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) b.push([ball(0.026 - i * 0.0035, 0), i % 2 ? C.haar : C.haar2, [s * (0.026 + (i % 2) * 0.004), -0.02 - i * 0.034, 0], [i, s, i], [1, 1.2, 0.9]]); b.push([cyl(0.0165, 0.0165, 0.02, 6), C.messing, [s * 0.027, -0.142, 0]], [new THREE.ConeGeometry(0.014, 0.04, 5), C.haar2, [s * 0.027, -0.17, 0], [Math.PI, 0, 0]]); } mesh(bart, b, mat, 0.1);
  return bart;
}
// Bärenfell über den Schultern, fällt auf der rechten Brust tiefer
export function hueterFell(chest, mesh, mat, C) {
  const f = []; for (let i = 0; i < 21; i++) { const a = i / 21 * TAU, s = Math.sin(a), c = Math.cos(a), r = 0.232 + (i % 2) * 0.022; f.push([new THREE.ConeGeometry(0.082, 0.21, 5), i % 3 ? C.fell : C.fell2, [s * r, 0.372 - 0.04 * (i % 2), c * r * 0.68 + 0.01], [c * -2.5, 0, s * 2.5]], [ball(0.076, 0), i % 2 ? C.fell2 : C.fell, [s * 0.165, 0.43, c * 0.125 + 0.01], [i, i, 0]]); }
  for (let i = 0; i < 6; i++) f.push([new THREE.ConeGeometry(0.06, 0.16, 4), i % 2 ? C.fell : C.fell2, [0.12 - i * 0.012 + (i % 2) * 0.05, 0.3 - i * 0.035, -0.155 + i * 0.002], [Math.PI + 0.15, i, 0]]); f.push([cyl(0.034, 0.034, 0.018, 8), C.messing, [-0.09, 0.35, -0.172], [1.4, 0, 0]], [new THREE.BoxGeometry(0.34, 0.075, 0.27), C.leder, [0, 0.03, 0]]);
  mesh(chest, f, mat, 0.13);
}
// Schildbild des Hüters: ockerfarbener Himmel über dunkler See, dazwischen drei Wellenbänder
export function hueterSchild(g) {
  g.fillStyle = '#c9952f'; g.fillRect(0, 0, 256, 256); g.translate(128, 128); g.rotate(-Math.PI / 2); g.translate(-128, -128); const welle = (y, c) => { g.beginPath(); g.moveTo(0, 256); for (let x = 0; x <= 256; x += 4) g.lineTo(x, y + Math.sin(x / 256 * TAU * 2 + y * 0.03) * 13); g.lineTo(256, 256); g.fillStyle = c; g.fill(); };
  welle(98, '#e0d5b6'); welle(122, '#3f6b5c'); welle(158, '#e0d5b6'); welle(172, '#26403a');
}
