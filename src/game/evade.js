// Ausweichen: Rolle und seitlicher Ausweichschritt. Tempo, Kosten und Schutzzeit in data/combat.json (dodge, dodge.step).
// Beide laufen über player.roll = {t, x, z, step}. Alles hier hängt nur von t und der Richtung ab, dadurch sieht es bei Mitspielern gleich aus.
import * as THREE from 'three';
import data from '../data/combat.json';
import { pose, blend, clamp01, smooth, lerp } from './rigmath.js';
const D = data.player.dodge, S = D.step, TAU = Math.PI * 2;
export const evadeSpec = r => r.step ? S : D;
// Tempo über die Dauer (u = 0..1): voll, dann auslaufend
export const evadeSpeed = (r, u) => r.step ? S.speed * (u < 0.5 ? 1 : lerp(1, 0.22, (u - 0.5) / 0.5)) : D.speed * (u < 0.7 ? 1 : lerp(1, 0.4, (u - 0.7) / 0.3));
const travel = u => S.speed * S.time * (u < 0.5 ? u : 0.5 + (u - 0.5) - 0.78 * (u - 0.5) ** 2); // Weg bis u

// ---------------------------------------------------------------- Rolle: Abdruck und Hechten, eingerollt über die Schulter, aufkommen und in den Lauf aufstehen
const DIVE = pose({ p: [0, 0.74, 0, -0.62, 0, 0], c: [-0.34, 0.1, 0], h: [0.5, 0], R: [0.3, 0.42, -0.36], a: [[1, 0.25, -0.35], [0, -0.3, -1]], L: [-0.2, 0.44, -0.4], s: [[0.1, 1, -0.3], [-1, 0, -0.35]], fl: [-0.1, -0.68, 0.36], fr: [0.1, -0.78, 0.16] });
const TUCK = pose({ p: [0, 0.4, 0, -0.35, 0, 0], c: [-0.95, 0.08, 0.05], h: [-0.72, 0.1], R: [0.27, 0.0, -0.3], a: [[1, 0.2, 0.05], [0, 0, -1]], L: [-0.22, 0.04, -0.36], s: [[0, 1, -0.6], [-0.75, -0.2, -0.8]], fl: [-0.1, -0.33, -0.3], fr: [0.1, -0.29, -0.22] });
const LAND = pose({ p: [0, 0.5, 0, -0.3, -0.1, 0], c: [-0.55, 0.12, 0], h: [0.3, 0], R: [0.38, 0.0, -0.14], a: [[0.6, 0.1, -0.9], [0, -1, 0]], L: [-0.24, 0.12, -0.36], s: [[0.1, 1, -0.3], [-0.8, 0, -0.7]], fl: [-0.12, -0.42, -0.36], fr: [0.12, -0.4, 0.14] });
const RISE = pose({ p: [0, 0.74, 0, -0.3, 0.05, 0], c: [-0.3, 0.05, 0], h: [0.4, 0], R: [0.36, 0.06, 0.02], a: [[0.35, 0.3, -1], [0, -1, -0.3]], L: [-0.26, 0.16, -0.26], s: [[0.05, 1, -0.2], [-1, 0, -0.5]], fl: [-0.11, -0.7, -0.24], fr: [0.11, -0.66, 0.26] });
const KEYS = [[0, DIVE], [0.16, DIVE], [0.36, TUCK], [0.62, TUCK], [0.8, LAND], [1, RISE]];
const T = new Float32Array(31);
export const rollSpin = u => -TAU * (0.1 * smooth(0, 0.2, u) + 0.9 * smooth(0.06, 0.86, u));
export function rollPose(o, u, w) { let i = 0; while (i < KEYS.length - 2 && u >= KEYS[i + 1][0]) i++; T.set(KEYS[i][1]); blend(T, KEYS[i + 1][1], smooth(KEYS[i][0], KEYS[i + 1][0], u)); blend(o, T, w); }

// Körperpunkte mit Radius: der tiefste liegt auf dem Boden, so schwebt nichts und nichts versinkt
const _v = new THREE.Vector3();
export function groundRoll(m, w, u) {
  m.root.updateMatrixWorld(true); const y0 = m.root.position.y; let low = 9; const at = (g, x, y, z, r) => { low = Math.min(low, _v.set(x, y, z).applyMatrix4(g.matrixWorld).y - y0 - r); };
  at(m.head, 0, 0.14, 0.01, 0.14); at(m.chest, 0, 0.36, 0.09, 0.12); at(m.chest, 0, 0.12, 0.09, 0.1); at(m.pelvis, 0, 0, 0.07, 0.13); for (const a of [m.aR, m.aL]) { at(a.up, 0, 0, 0, 0.08); at(a.hand, 0, 0, 0, 0.04); } for (const l of [m.lL, m.lR]) { at(l.low, 0, 0, 0, 0.065); at(l.foot, 0, -0.085, -0.16, 0); at(l.foot, 0, -0.085, 0.05, 0); }
  const hop = 0.1 * Math.sin(Math.PI * clamp01(u / 0.26)); m.spin.position.y += (hop - low) * w;
}

// ---------------------------------------------------------------- Ausweichschritt: Abdruck vom äußeren Bein, flacher Satz, inneres Bein fängt ab
const STEP = pose({ p: [0, 0.79, 0, -0.1, 0, 0], c: [-0.16, 0, 0], h: [0.2, 0], R: [0.4, 0.12, 0.02], a: [[0.45, 0.8, -0.5], [0, -0.5, -0.8]], L: [-0.2, 0.24, -0.36], s: [[0.05, 1, 0.05], [-0.45, 0, -1]] });
export function stepPose(o, u, dx, dz, w) { // dx, dz: Richtung im Figurraum (x rechts, z hinten)
  T.set(STEP); const go = smooth(0, 0.22, u) * (1 - smooth(0.42, 0.78, u)), stop = smooth(0.5, 0.75, u) * (1 - smooth(0.85, 1, u));
  T[1] += 0.05 * go - 0.07 * stop; T[0] -= dx * 0.07 * stop - dx * 0.05 * go; T[2] += dz * 0.05 * go; T[5] -= dx * (0.24 * go - 0.13 * stop); T[8] -= dx * (0.12 * go - 0.12 * stop); T[3] += dz * (0.2 * go - 0.12 * stop); T[7] -= dx * 0.28 * go; T[4] -= dx * 0.16 * go; T[10] += dx * 0.4 * go; T[11] += Math.max(0, -dx) * 0.1 * go; T[18] -= Math.max(0, dx) * 0.12 * go; blend(o, T, w);
}
// Füße: der hintere bleibt am Boden stehen, bis das Bein gestreckt ist, der vordere greift weit aus und steht dann fest
export function stepFoot(i, u, dx, dz, wide, q) {
  const s = i ? 1 : -1, lead = Math.abs(dx) > 0.3 ? (dx > 0) === !!i : !!i === dz < 0, base = s * wide; let off, up = 0, r = 0; const A = 0.3, B = 0.68;
  if (lead) { if (u < B) { const k = smooth(0, B, u); off = 0.5 * k; up = 0.13 * Math.sin(Math.PI * clamp01(u / B)); } else off = 0.5 - (travel(u) - travel(B)); }
  else { const o0 = -travel(A); if (u < A) { off = -travel(u); up = 0.07 * smooth(0.1, A, u); r = -0.5 * smooth(0.1, A, u); } else { const k = smooth(A, 1, u); off = lerp(o0, 0.5 - (travel(1) - travel(B)) - 0.22, k); up = 0.07 * (1 - k) + 0.1 * Math.sin(Math.PI * k); r = -0.5 * (1 - k); } }
  q.x = base + dx * off; q.z = 0.02 + dz * off; q.up = up; q.r = r;
}
