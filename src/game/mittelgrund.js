// Felsen im Abgrund zwischen unserer Höhle und dem Rundbild: Wandpfeiler links und rechts, Nadeln und niedrige Klippen im tieferen See. Echte Geometrie, die sich beim Fahren verschiebt.
// Sie steht gestaffelt, löst sich nach hinten im Dunst auf (ROCK_F, uRim) und verdeckt so, wo das Bild beginnt.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, lerp, perlin, smooth } from '../core/noise.js';

const TAU = Math.PI * 2;
// Ein Fels: r = Radius am Fuß, h = Höhe über y0, taper = wie spitz, flare = wird oben wieder breiter (trägt die Decke), lean = Neigung in Metern
function rock(n, x, z, y0, h, r, { taper = 0.7, flare = 0, lean = [0, 0], flat = 1, turn = 0, rough = 1 }, low) {
  const A = low ? 16 : 26, B = Math.max(8, Math.round((low ? 12 : 22) * clamp(h / 90, 0.6, 1.6))), P = [], L = [], I = [], c = Math.cos(turn), s = Math.sin(turn);
  for (let j = 0; j <= B; j++) { const t = j / B, y = y0 + t * h, cap = 1 - smooth(0.90, 1, t) * (flare ? 0 : 0.75), k = (1 - taper * t ** 0.8 + flare * smooth(0.55, 1, t) ** 2 + 0.35 * smooth(0.12, 0, t)) * cap;
    for (let i = 0; i < A; i++) { const a = i / A * TAU, u = Math.cos(a), v = Math.sin(a), R = r * k, fine = clamp(r / 26, 0.3, 1);
      const ledge = y / 11 + 1.4 * n(x + u * 1.3, y / 60, z + v * 1.3), step = ledge - Math.floor(ledge), q = R * (1 + rough * (0.42 * n(x * 0.1 + u * 1.1, y / 70, z * 0.1 + v * 1.1) + 0.26 * n(x * 0.3 + u * 2.6, y / 34, z * 0.3 + v * 2.6))) + fine * rough * (3.4 * n(u * 5 + x, y / 13, v * 5 + z) + 2.4 * (step < 0.8 ? step / 0.8 : (1 - step) * 5) - 1.2);
      const gx = u * q, gz = v * q * flat; P.push(x + gx * c - gz * s + lean[0] * t * t + r * 0.35 * n(y / 60, x, 3), y + (t === 1 ? 0 : 1.6 * fine * n(u * 3 + x, y / 9, v * 3)), z + gx * s + gz * c + lean[1] * t * t + r * 0.35 * n(y / 60, z, 7)); L.push(0.45 + 0.4 * t, 0.30); if (j < B) { const o = j * A + i, e = j * A + (i + 1) % A; I.push(o, o + A, e, e, o + A, e + A); } } }
  const o = P.length / 3, m = o - A; let X = 0, Y = 0, Z = 0; for (let i = 0; i < A; i++) { X += P[(m + i) * 3]; Y += P[(m + i) * 3 + 1]; Z += P[(m + i) * 3 + 2]; I.push(m + i, o, m + (i + 1) % A); } P.push(X / A, Y / A + r * 0.1, Z / A); L.push(0.9, 0.3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aLit', new THREE.Float32BufferAttribute(L, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}

// rim = Tiefe der Kante, x0 = Mitte der Öffnung, floor = Höhe des tieferen Sees, clear = Blickrichtungen [Winkel, halbe Breite], die offen bleiben, ramps = Felsrücken unserer Höhle, neben denen nichts steht. Rückgabe: Geometrie und Füße [x, z, r] für die Gischt
// Fahrrinne: Paare alter Steinstelen mit schwachem Licht führen über den tieferen See zum hellen Fluchtpunkt (way = seine Richtung), als gäbe es einen Weg hinaus
export function mittelgrund({ r, seed, rim, x0, floor, clear, way, low, ramps = [] }) {
  const n = perlin(seed), G = [], feet = [], lamps = [], eye = rim + 110, span = (a, b) => a + (b - a) * r(), blocks = (x, z, w) => { const D = eye - z, a = Math.atan2(x - x0, D), h = Math.atan2(w, D); return clear.some(([c, e]) => Math.abs(a - c) < e + h); };
  const near = (x, z, R) => ramps.some(q => q.P.some(p => Math.hypot(p[0] - x, p[1] - z) < R + q.w + 12));
  const put = (x, z, h, R, o) => { if (near(x, z, R) || feet.some(f => Math.hypot(f[0] - x, f[1] - z) < (f[2] + R) * 0.8)) return false; G.push(rock(n, x, z, floor - 6, h + 6, R, o, low)); feet.push([x, z, R]); return true; };
  for (const [i, d] of [34, 84, 150, 240, 360, 520].entries()) for (const s of [-1, 1]) { if (r() < 0.12 && i) continue; /* manche fehlen */ const D = 110 + d, w = 13 + d * 0.045, x = x0 + Math.tan(way) * D + s * w / Math.cos(way) + span(-2, 2), z = rim - d + s * Math.sin(way) * w, top = span(7, 11) + d * 0.022, R = 2.6 + d * 0.005; if (near(x, z, R - 8)) continue; G.push(rock(n, x, z, floor - 6, top - floor + 6, R, { taper: 0.35, lean: [span(-3, 3), span(-2, 2)], turn: way, rough: 0.35 }, true)); feet.push([x, z, R]); lamps.push([x, top + 1.6, z, 1 + d * 0.004]); }
  for (const s of [-1, 1]) for (let i = 0, d = span(24, 50); i < 4; i++, d += span(60, 120)) { // Pfeiler: führen unsere Seitenwände in die Weite, jeder steht weiter außen und tiefer im Dunst
    const R = span(26, 46) * (1 + d / 420), x = x0 + s * (span(104, 140) + d * span(0.42, 0.75)), full = r() < 0.6; if (blocks(x, rim - d, R * 0.7) && full) continue; put(x, rim - d, full ? 330 : span(70, 190), R, full ? { taper: span(0.15, 0.4), flare: span(0.7, 1.5), flat: span(0.7, 1.4), turn: r() * 3 } : { taper: span(0.5, 0.8), lean: [span(-14, 14), 0], flat: span(0.7, 1.4), turn: r() * 3 }); }
  for (let i = 0, k = 0; i < 160 && k < (low ? 9 : 15); i++) { const d = 26 + 400 * r() ** 1.5, side = r() * 2 - 1, x = x0 + side * (60 + d * 0.8), tall = r() < 0.4, h = -floor + (tall ? span(14, 95) : span(-30, 7)), R = tall ? h * span(0.13, 0.24) : span(9, 26); // Nadeln ragen über unsere Wasserlinie, niedrige Klippen sieht man erst von der Kante
    if (Math.abs(x - x0) < 42 && d < 60 || tall && blocks(x, rim - d, R * 0.8)) continue; if (put(x, rim - d, h, R, { taper: tall ? span(0.55, 0.85) : span(0.2, 0.5), lean: [span(-0.12, 0.12) * h, 0], flat: span(0.65, 1.5), turn: r() * 3 })) k++; }
  return { geo: mergeGeometries(G), feet, lamps };
}
