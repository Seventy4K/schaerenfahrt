// Gangarten der Figur: Gehen, Laufen, Sprint, Sprungbein, Hanglage. player.js mischt das Ergebnis mit Kampf, Schwimmen usw.
// Phase 0 = linker Fuß setzt vorn auf, 0.5 = rechter. Arme schwingen gegengleich (linker Fuß vorn -> rechte Hand vorn).
import { pose, blend, clamp01, smooth, lerp } from './rigmath.js';

// A = linker Fuß vorn, B = rechter Fuß vorn. Aufbau siehe pose()
const RUN_A = pose({ p: [0, 0.895, 0, -0.08, -0.13, -0.03], c: [-0.13, 0.3, 0.02], h: [0.17, -0.15], R: [0.25, 0.2, -0.33], a: [[0.16, 0.85, -0.6], [0, -0.6, -0.85]], L: [-0.35, 0.05, 0.1], s: [[0, 1, -0.1], [-1, 0, 0]] });
const RUN_B = pose({ p: [0, 0.895, 0, -0.08, 0.13, 0.03], c: [-0.13, -0.3, -0.02], h: [0.17, 0.15], R: [0.36, 0.03, 0.08], a: [[0.28, 0.35, -0.95], [0, -0.95, -0.35]], L: [-0.25, 0.19, -0.24], s: [[0.05, 1, -0.15], [-1, 0, -0.55]] });
const SPR_A = pose({ p: [0, 0.905, 0, -0.15, -0.19, -0.045], c: [-0.2, 0.44, 0.03], h: [0.29, -0.23], R: [0.2, 0.35, -0.35], a: [[0.3, 0.8, -0.6], [0, -0.6, -0.8]], L: [-0.36, 0.02, 0.21], s: [[0, 1, -0.4], [-1, 0, 0.15]] });
const SPR_B = pose({ p: [0, 0.905, 0, -0.15, 0.19, 0.045], c: [-0.2, -0.44, -0.03], h: [0.29, 0.23], R: [0.35, 0.02, 0.25], a: [[0.32, -0.2, -1], [0, -1, 0.2]], L: [-0.22, 0.29, -0.32], s: [[0.1, 1, -0.25], [-0.85, 0, -0.6]] });
const LEAP = { arms: [SPR_A, SPR_B], lead: [-0.52, -0.46], trail: [-0.64, 0.5] };

// Schwungbein: [u, z in Schrittlängen S (vorn +), Knöchelhöhe über Stand, Fußneigung (negativ = Ferse hoch)]
const SW = [0.24, 0.47, 0.69, 0.86];
const WALK = { front: 0.5, off: -0.55, hit: 0.32, k: [[-0.38, 0.1, -0.6], [0.0, 0.1, -0.25], [0.36, 0.07, 0.12], [0.5, 0.035, 0.3]] };
const RUN = { front: 0.46, off: -0.85, hit: 0.2, k: [[-0.6, 0.27, -1.3], [-0.14, 0.33, -1.0], [0.34, 0.24, -0.25], [0.56, 0.11, 0.15]] };
const SPRINT = { front: 0.41, off: -1.0, hit: 0.06, k: [[-0.64, 0.4, -1.75], [-0.2, 0.52, -1.5], [0.32, 0.42, -0.6], [0.57, 0.2, 0.05]] };
const TOE = 0.16, ANK = 0.085, P = Array.from({ length: 6 }, () => [0, 0, 0, 0]);
const planted = (r, out) => { // Knöchel, wenn Ballen bzw. Ferse am Boden bleibt
  if (r < 0) { const c = Math.cos(r), s = -Math.sin(r); out.up = ANK * c + TOE * s - ANK; out.fwd = TOE - (TOE * c - ANK * s); } else { out.up = 0.05 * Math.sin(r); out.fwd = 0; } return out;
};
const E = { up: 0, fwd: 0 };

// Schrittmaß bei Tempo sp und Steigung g (Höhe je Meter in Laufrichtung)
export function stride(sp, sprint, g) { const L = (0.95 + 0.36 * sp) * (1 - 0.34 * clamp01(g) - 0.22 * clamp01(-g)); return { L, duty: Math.min(0.62, (0.8 + 0.12 * sprint) / L) }; }

// Fußbahn: f = Phase des Fußes, w = {run, sprint, fw (1 = vorwärts)}. out: {z vorwärts in m, up, r}
export function footPath(f, L, duty, w, g, out) {
  const S = L * duty, run = w.run * w.fw, spr = w.sprint * w.fw, mix = k => lerp(lerp(WALK[k], RUN[k], run), SPRINT[k], spr), front = mix('front'), off = mix('off'), hit = mix('hit');
  if (f < duty) { const u = f / duty, r = hit * (1 - smooth(0, 0.3, u)) + off * smooth(0.45, 1, u) ** 1.4; planted(r, E); out.z = (front - u) * S + E.fwd; out.up = E.up; out.r = r; return out; }
  const u = (f - duty) / (1 - duty); planted(off, E); P[0][0] = 0; P[0][1] = (front - 1) * S + E.fwd; P[0][2] = E.up; P[0][3] = off; planted(hit, E); P[5][0] = 1; P[5][1] = front * S; P[5][2] = E.up; P[5][3] = hit;
  for (let i = 0; i < 4; i++) { const p = P[i + 1]; p[0] = SW[i]; for (let j = 0; j < 3; j++) p[j + 1] = lerp(lerp(WALK.k[i][j], RUN.k[i][j], run), SPRINT.k[i][j], spr) * (j ? 1 : S); p[2] = p[2] * (1 - 0.55 * clamp01(-g * 1.4)) + 0.1 * clamp01(g) * (i === 1 || i === 2 ? 1 : 0.4); }
  let i = 0; while (i < 4 && u > P[i + 1][0]) i++; const a = P[i], b = P[i + 1], h = b[0] - a[0], t = (u - a[0]) / h, t2 = t * t, t3 = t2 * t, vEnd = -S * (1 - duty) / duty * 0.3;
  const res = j => { const ta = i ? (b[j] - P[i - 1][j]) / (b[0] - P[i - 1][0]) : j === 1 ? vEnd : j === 2 ? 1.1 * run : (b[j] - a[j]) / h, tb = i < 4 ? (P[i + 2][j] - a[j]) / (P[i + 2][0] - a[0]) : j === 1 ? vEnd : (b[j] - a[j]) / h; return (2 * t3 - 3 * t2 + 1) * a[j] + (t3 - 2 * t2 + t) * h * ta + (3 * t2 - 2 * t3) * b[j] + (t3 - t2) * h * tb; };
  out.z = res(1); out.up = Math.max(0, res(2)); out.r = res(3); return out;
}

// Oberkörper im Takt. s: {phase, duty, mv (Bewegung am Boden 0..1), run, sprint, lz (-1 vorwärts), acc (m/s² nach vorn), g, idle, t}
const T = new Float32Array(31);
export function bodyGait(o, s) {
  const c = Math.cos((s.phase - s.duty / 2) * Math.PI * 2), fw = -s.lz, k = 0.5 - 0.5 * c, walk = s.mv * (1 - s.run); // c = +1: linker Fuß vorn
  T.set(RUN_A); blend(T, RUN_B, k); blend(o, T, s.run * (0.4 + 0.6 * s.mv)); T.set(SPR_A); blend(T, SPR_B, k); blend(o, T, s.sprint);
  o[4] -= c * 0.1 * walk * fw; o[7] += c * 0.2 * walk * fw; o[10] -= c * 0.09 * walk * fw; // Gehen: Hüfte und Schultern gegengleich
  const arm = 0.11 * walk; o[13] -= c * arm; o[12] += Math.max(0, c) * arm * 0.4; o[20] += c * arm * 0.8; o[19] += Math.max(0, -c) * arm * 0.3;
  o[1] -= Math.cos((s.phase - s.duty / 2) * Math.PI * 4 - 0.35) * (0.013 + 0.017 * s.run + 0.012 * s.sprint) * s.mv; o[0] += Math.sin((s.phase - s.duty / 2) * Math.PI * 2 + Math.PI / 2) * -0.016 * s.mv * (1 - 0.5 * s.sprint); // tief im Stand, hoch im Flug; Gewicht über dem Standbein
  const lean = Math.max(-0.26, Math.min(0.2, s.acc * 0.01)); o[3] -= lean * 0.55; o[6] -= lean * 0.45; o[9] += lean * 0.6; if (lean < 0) { o[1] += lean * 0.28; o[2] -= lean * 0.2; } // Antritt nach vorn, Bremsen nach hinten und in die Knie
  const up = clamp01(s.g / 0.9) * s.mv, dn = clamp01(-s.g / 0.9) * s.mv; o[3] -= 0.2 * up - 0.1 * dn; o[6] -= 0.2 * up - 0.08 * dn; o[9] += 0.22 * up; o[2] -= 0.08 * up; o[1] -= 0.03 * dn; // Hang
  if (s.idle > 0.01) { const a = Math.sin(s.t * 0.62) * s.idle, b = Math.sin(s.t * 0.37 + 1) * s.idle; o[0] += a * 0.018; o[5] -= a * 0.022; o[8] += a * 0.03; o[7] += b * 0.05; o[10] += (b * 0.75 + 0.25 * Math.sin(s.t * 0.93)) * 0.22 * s.idle; o[13] += a * 0.012; }
}

// Sprung aus dem Lauf: weiter Satz, das vordere Bein führt. side: 0 = links vorn, 1 = rechts vorn; fall 0..1
export function leapPose(o, side, fall, w) {
  if (w <= 0.01) return; T.set(LEAP.arms[side]); const f = 25 + side * 3, b = 28 - side * 3, e = 1 - 0.45 * fall; T[1] = 0.92; T[3] = -0.1; T[6] = -0.12 - 0.08 * fall; T[9] = 0.12 - 0.12 * fall; T[4] *= 0.8;
  T[f] = side ? 0.1 : -0.1; T[f + 1] = lerp(LEAP.lead[0], -0.74, fall); T[f + 2] = LEAP.lead[1] * e; T[b] = side ? -0.1 : 0.1; T[b + 1] = LEAP.trail[0]; T[b + 2] = LEAP.trail[1] * e; T[12] += 0.12; T[19] += 0.1; T[11] += 0.08; T[18] -= 0.08; blend(o, T, w);
}

// Lange Waffen (Speer): Hand ruhiger, Spitze bleibt schräg vorn oben statt mitzupendeln
const LONG = pose({ R: [0.33, 0.12, -0.08], a: [[0.1, 0.62, -0.85], [0, -0.85, -0.62]] });
export function steadyLong(o, w) { if (w <= 0.01) return; T.set(o); for (let i = 11; i < 18; i++) T[i] = LONG[i]; const x = o[11], y = o[12], z = o[13]; blend(o, T, w); o[11] += (x - o[11]) * 0.3; o[12] += (y - o[12]) * 0.3; o[13] += (z - o[13]) * 0.3; }
