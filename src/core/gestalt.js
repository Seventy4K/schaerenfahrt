// Gestalt der großen Halle aus dem Seed: Biegung, Querschnitt, Engen und Kammern, Absätze, Licht, Rückwand und Felsformen. Keine Vorlagen, nur Regeln; gilt für Höhlen der Form 2 (caveSeed in hohlraum.js).
// Ein einziger Schub (Richtung und Neigung) bestimmt, wohin Schichten, Säulen, Platten und Zapfen einer Höhle kippen. Dadurch wirkt sie gewachsen und nicht zusammengewürfelt.
// Fest bleiben nur der Anfang des Kanals im Schacht und die Kante (RIM), dahinter liegt das Rundbild. Einfahrt und Hallenachse wandern: von hinten geradeaus oder schräg, oder durch die Seitenwand. So liegt der Abgrund mal voraus, mal links, mal rechts.
import { clamp, hashString, lerp, rng, smooth } from './noise.js';
const TAU = Math.PI * 2;
export const bend = (S, z) => { const t = clamp((30 - z) / 248, 0, 1), s = Math.sin(Math.PI * t); return (S.bow[0] + S.bow[1] * Math.cos(Math.PI * t)) * s * s + (S.x0 || 0) * (1 - t * t * (3 - 2 * t)); }; // Versatz der Mitte, gleich in GLSL (BEND_GLSL)
export const BEND_GLSL = 'uniform vec4 uBend; float bend(float z){ float k=clamp((30.-z)/248.,0.,1.), t=3.14159265*k, s=sin(t); return (uBend.x+uBend.y*cos(t))*s*s+uBend.w*(1.-k*k*(3.-2.*k)); }';

export const path = (P, x, z) => { let d = 1e9; for (let i = 1; i < P.length; i++) { const [ax, az] = P[i - 1], [bx, bz] = P[i], ux = bx - ax, uz = bz - az, t = clamp(((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz), 0, 1); d = Math.min(d, Math.hypot(x - ax - ux * t, z - az - uz * t)); } return d; }; // Abstand zu einem Streckenzug [[x, z]]

const memo = new Map();
export function plan(seed) {
  let S = memo.get(seed); if (S) return S; const r = rng(hashString(seed + '|gestalt')), span = (a, b) => a + (b - a) * r(), either = () => r() < 0.5 ? -1 : 1, few = (a, b) => Math.floor(span(a, b + 1));
  S = { form: 2, bow: [either() * (r() < 0.5 ? span(66, 104) : span(8, 60)), either() * span(0, 60)] }; // die Hälfte der Hallen biegt so stark, dass der Abgrund erst hinter der Biegung auftaucht
  // Einfahrt: flank = durch die Seitenwand (dann liegt der Abgrund seitlich und hinter einem eine dunkle Bucht), sonst am hinteren Ende, bis zu 110 m neben der Achse des Abgrunds
  const flank = r() < 0.5, hand = either(), TOP = S.top = flank ? span(-24, 26) : span(34, 62), LEN = flank ? span(60, 95) : span(80, 118); S.x0 = flank ? -hand * span(16, 84) : hand * span(0, 110);
  for (let i = 0; i < 30; i++) { let far = 0; for (let z = -10; z > -220; z -= 8) far = Math.max(far, Math.abs(bend(S, z))); if (far < 112) break; S.bow[0] *= 0.88; S.bow[1] *= 0.88; } S.lane = z => 4 + bend(S, z);
  // Querschnitt: niedrig und breit, schmale Schlucht, Kuppel; dazu Schräglage
  S.lean = either() * span(0, 0.34); S.h = span(104, 226); S.w = span(96, 176); const room = z => 178 - Math.abs(bend(S, z)) - Math.abs(S.lean) * S.h * 0.4; S.ex = span(1.7, 3.6); S.ey = span(1.6, 3.2); S.round = 2 / (S.ex + S.ey);
  // Engen und Kammern entlang der Halle; die Enge verstellt den Blick, dahinter öffnet es sich wieder
  S.waves = []; for (let z = -span(18, 60); z > -215; z -= span(38, 85)) { const s = r() < 0.6 ? 1 : -0.9; S.waves.push({ z, d: span(9, 24), w: s * span(14, 64), h: s * span(6, 60) }); }
  S.mouth = [span(46, 172), span(66, 232)]; // Öffnung zum Abgrund: vom engen Tor bis zur ganzen Breite
  S.W = z => { const t = clamp((TOP - z) / LEN, 0, 1), k = Math.sqrt(Math.max(0, 1 - (1 - t) ** 2)); let w = S.w; for (const q of S.waves) w -= q.w * Math.exp(-(((z - q.z) / q.d) ** 2)); return 1 + k * lerp(clamp(w, 76, Math.max(78, room(z))), S.mouth[0], smooth(-165, -238, z)); };
  S.T = z => { const t = clamp((TOP - z) / LEN, 0, 1), k = Math.sqrt(Math.max(0, 1 - (1 - t) ** 2)); let h = S.h; for (const q of S.waves) h -= q.h * Math.exp(-(((z - q.z) / q.d) ** 2)); return 1 + k * lerp(clamp(h, 88, 236), S.mouth[1], smooth(-165, -238, z)); };
  let slim = 1e9; for (let z = Math.min(-28, TOP - 60); z > -240; z -= 6) slim = Math.min(slim, S.W(z)); S.fly = clamp(Math.min(slim * 0.6 - Math.abs(S.lean) * 62 - 12, span(18, 40)) / 48, 0.3, 1); S.air = 10 + 46 * S.fly; // Flugraum: halbe Breite, die über dem See frei bleibt
  S.hull = (x, y, z) => { const W = S.W(z), T = S.T(z), u = Math.abs((x - S.lane(z) - S.lean * Math.max(y, 0)) / W), v = Math.max(y, 0) / T; return Math.min((1 - (u ** S.ex + v ** S.ey) ** S.round) * Math.min(W, T), (TOP + 2 - z) * 1.5); };
  S.backZ = (x, y) => { let z = TOP; for (; z > TOP - 100; z -= 0.5) if (S.hull(x, y, z) > 0) break; return z; };
  // Kanal vom Schacht bis zur Einfahrt; way = Abstand vom Fahrwasser, das immer frei bleibt; enter = in der Halle angekommen
  const head = [[54, 156], [34, 141], [10, 132], [-1, 112], [2, 96]]; /* erst danach darf er abbiegen, bis dahin reicht das Netz des Schachts */ if (flank) { const z = TOP - span(38, 78), wall = q => hand * S.lane(q) + S.W(q); let out; for (let i = 0; i < 12; i++) { out = 0; for (let q = TOP; q >= z - 6; q -= 4) out = Math.max(out, wall(q)); if (out < 88 || Math.abs(S.x0) > 102) break; S.x0 -= hand * 8; } /* die Halle rückt zur anderen Seite, sonst wird der Kanal zu lang */ const X = hand * (out + 21); S.entry = [hand * (wall(z) - 3), z]; S.canal = [...head, [X * 0.55, Math.max(TOP + 36, 76)], [X, TOP + 16], [X, z + 20], S.entry]; }
  else { const x = S.lane(TOP); S.entry = [x, TOP - 5]; S.canal = [...head, [x * 0.45, TOP + (96 - TOP) * 0.72], [x * 0.92, TOP + 17], S.entry]; }
  S.flank = flank ? hand : 0; const join = z => [S.lane(z), z], J = flank ? join(S.entry[1] - 34) : join(S.entry[1] - 20), spur = [S.entry, J]; S.way = (x, z) => Math.min(Math.abs(x - S.lane(z)), path(spur, x, z), z > J[1] - 30 ? path(S.canal, x, z) : 1e9); S.spur = J;
  S.enter = (x, z) => Math.hypot(x - S.entry[0], z - S.entry[1]) < 9 || z < TOP - 4 && S.hull(x, 1, z) > 2;
  const swarm = Math.min(-28, TOP - 62), wing = Math.min(-16, TOP - 56); S.run = [(swarm - 196) / 2, (swarm + 196) / 2]; S.lap = [(wing - 304) / 2, (wing + 304) / 2]; S.tube = Math.min(0, TOP - 34); // Runden von Schwarm und Seglern: Mitte und halbe Länge
  for (let i = 0; i < 40; i++) { const z = span(-205, Math.min(-84, TOP - 100)), s = either(); S.light = [S.lane(z) + s * span(14, 34), z]; S.sky = [S.light[0], 300, z]; S.roof = Math.min(110, S.T(z) * 0.62); if (S.way(...S.light) > 13 && Math.hypot(S.light[0] - S.entry[0], z - S.entry[1]) > 60) break; }
  { const az = r() * TAU, t = span(0.06, 0.62); S.push = [Math.cos(az), Math.sin(az)]; S.tilt = t; S.dip = [Math.cos(az) * Math.sin(t), Math.cos(t), Math.sin(az) * Math.sin(t)]; }
  // Absätze an den Wänden, je mit Wasser; mal keiner, mal übereinander
  S.ledges = []; for (let i = few(0, 3), t = 0; i > 0 && t < 30; t++) { const s = either(), z = span(-180, Math.min(-30, TOP - 62)), half = span(18, 46), e = S.W(z) * span(0.62, 0.9), top = span(26, 128); if (e < S.air + 12 || S.way(S.lane(z) + s * e, z) < half * 0.5 + 16 || S.flank === s && z + half > S.entry[1] - 24 || S.ledges.some(o => o.s === s && Math.abs(o.z - z) < o.half + half)) continue; const l = { s, z, half, e, top, run: span(5, 11), wet: r() < 0.8 }; S.ledges.push(l); i--; if (r() < 0.45 && top < 90) S.ledges.push({ ...l, e: e + span(14, 24), top: top + span(22, 44), half: half * span(0.5, 0.9), run: span(2, 6) }); }
  S.shore = (x, z) => { const d = x - S.lane(z), s = Math.sign(d); let e = S.W(z) * 0.94; for (const l of S.ledges) if (l.s === s && Math.abs(z - l.z) < l.half + 5) e = Math.min(e, l.e); return e - Math.abs(d); }; // Meter bis zur Wand auf Höhe des Wassers
  // Rückwand rund um die Einfahrt: [x, y, Halbbreite, Halbhöhe, Tiefe], Vorsprünge und Sinterorgeln [x, Halbmesser, Höhe]
  const cx = S.lane(TOP), wall = m => cx + either() * span(24, Math.max(40, Math.min(S.w, 130) * m)); S.niches = Array.from({ length: few(3, 7) }, () => { const y = span(24, Math.min(110, S.h * 0.6)); return [y > 56 ? cx + (r() * 2 - 1) * Math.min(S.w, 110) * 0.5 : wall(0.6), y, span(6, 22), span(8, 18), span(11, 21)]; });
  S.noses = Array.from({ length: few(2, 6) }, () => [wall(0.7), span(6, 14), span(45, 155)]); S.organs = Array.from({ length: few(1, 4) }, () => [wall(0.6), span(7, 12), span(16, 86)]);
  S.falls = Array.from({ length: few(1, 4) }, () => { const z = span(-200, Math.min(-40, TOP - 60)); return [S.lane(z) + either() * span(22, S.W(z) * 0.6), z, span(0.5, 3.4)]; }).filter(([x, z]) => Math.hypot(x - S.light[0], z - S.light[1]) > 22 && S.way(x, z) > 18);
  S.stone = { kind: r(), sides: few(5, 9), sharp: span(0.45, 1.25), tilt: S.tilt * span(0.2, 0.9), n: few(50, 130), tall: span(8, 24) }; memo.set(seed, S); if (memo.size > 12) memo.delete(memo.keys().next().value); return S;
}

// ---------- Felsformen ----------
// Vier Grundkörper mit freier Lage: keil (runder Kegelstumpf a-b), platte (gekippter Quader), ring (stehender, gedrehter Bogen), scheibe (flacher Teller an der Wand). d = Abstand zur Oberfläche in m
const unit = v => { const l = Math.hypot(...v) || 1; return v.map(q => q / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const dist = {
  keil(q, x, y, z) { const px = x - q.a[0], py = y - q.a[1], pz = z - q.a[2], t = clamp((px * q.v[0] + py * q.v[1] + pz * q.v[2]) / q.l2, 0, 1), w = 1 + 0.16 * Math.sin(y / 9 + q.ph); return Math.hypot(px - q.v[0] * t, py - q.v[1] * t, pz - q.v[2] * t) - (q.ra + (q.rb - q.ra) * t ** q.pow) * w; },
  platte(q, x, y, z) { const p = [x - q.c[0], y - q.c[1], z - q.c[2]], e = q.B.map((b, i) => Math.abs(dot(p, b)) - q.s[i]); return Math.hypot(Math.max(e[0], 0), Math.max(e[1], 0), Math.max(e[2], 0)) + Math.min(Math.max(e[0], e[1], e[2]), 0) - 1.2; },
  ring(q, x, y, z) { const dx = x - q.c[0], dz = z - q.c[2], u = dx * q.d[0] + dz * q.d[1], w = dz * q.d[0] - dx * q.d[1] - q.sway * Math.sin(u / 34 + q.ph), k = Math.hypot(u / q.R, (y - q.c[1]) / q.H); return Math.hypot((k - 1) * Math.min(q.R, q.H), w) - q.ra * (1 + 0.45 * smooth(q.H * 0.5, 0, y)); },
  scheibe(q, x, y, z) { const h = Math.hypot(x - q.c[0], z - q.c[2]); return Math.max((h / q.ra - 1) * Math.min(q.ra, 9), Math.abs(y - q.c[1] + 0.12 * h) - q.th * (1.25 - 0.8 * Math.min(1, h / q.ra))); },
};
// alle Felsen an einem Punkt: [weich verschmolzener Abstand, fester Kern]. Der Kern bleibt auch, wo das Rauschen dünne Stellen durchfräße
export function rocksAt(list, x, y, z, out) {
  let d = 1e9, core = 1e9; for (const q of list) { const b = q.box; if (x < b[0] || x > b[1] || y < b[2] || y > b[3] || z < b[4] || z > b[5]) continue; const e = dist[q.k](q, x, y, z); core = Math.min(core, e + q.meat); const h = Math.max(6 - Math.abs(d - e), 0) / 6; d = Math.min(d, e) - h * h * 1.5; } out[0] = d; out[1] = core; return out;
}
// lands: Land der Halle, reach(l, dx, dz): seine Ausdehnung. Regeln: nichts steht auf Land, im Fahrwasser, im Lichtstrahl oder im Flugraum über dem See; zwischen zwei Füßen passt ein Boot durch
export function rocks(seed, S, lands, reach) {
  const r = rng(hashString(seed + '|felsen')), span = (a, b) => a + (b - a) * r(), either = () => r() < 0.5 ? -1 : 1, out = [], feet = [], few = (a, b) => Math.floor(span(a, b + 1));
  const ok = P => { const F = []; for (const [x, y, z, q] of P) { const side = Math.abs(x - S.lane(z)); if (z > Math.min(-10, S.top - 38) || y < 60 && S.way(x, z) < 22 + q || Math.hypot(x - S.entry[0], z - S.entry[1]) < 34 + q || z < -208 || Math.hypot(x - S.light[0], z - S.light[1]) < 27 + q) return false; if (y < 88 && side < (y > 14 ? S.air : 24) + q) return false;
      if (y < 13) { if (lands.some(l => { const dx = x - l.x, dz = z - l.z; return Math.hypot(dx, dz) - reach(l, dx, dz) < q * 1.2 + 5; }) || feet.some(f => Math.hypot(f[0] - x, f[1] - z) < f[2] + q + 13)) return false; F.push([x, z, q]); } else if (y < 30 && lands.some(l => l.id && Math.hypot(x - l.x, z - l.z) - reach(l, x - l.x, z - l.z) < q)) return false; } feet.push(...F); return true; };
  const add = (q, P, R, core) => { if (!ok(P)) return false; const M = 14 + R; q.box = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9]; for (const p of P) for (let i = 0; i < 3; i++) { q.box[i * 2] = Math.min(q.box[i * 2], p[i] - M); q.box[i * 2 + 1] = Math.max(q.box[i * 2 + 1], p[i] + M); } q.meat = core; out.push(q); return true; };
  const keil = (a, b, ra, rb, pow = 1) => { const v = b.map((w, i) => w - a[i]), n = 9, P = Array.from({ length: n }, (_, i) => { const t = i / (n - 1); return [...a.map((w, k) => w + v[k] * t), ra + (rb - ra) * t ** pow]; }); return add({ k: 'keil', a, v, l2: dot(v, v), ra, rb, pow, ph: r() * 9 }, P, Math.max(ra, rb), Math.min(ra, rb) * 0.45); };
  const spot = m => { const z = span(-204, -14), x = S.lane(z) + either() * span(24, S.W(z) * m); return [x, z]; }, tries = (n, t, f) => { for (let i = 0; i < t && n > 0; i++) if (f()) n--; };
  const slope = k => { const a = S.tilt * k + span(-0.08, 0.08), t = Math.tan(clamp(a, 0, 0.85)); return [S.push[0] * t, S.push[1] * t]; }; // in Richtung des Schubs gekippt
  const kinds = {
    pfeiler() { const slim = r(), [e, f] = slope(span(0.2, 0.9)); tries(slim < 0.3 ? few(2, 3) : slim < 0.7 ? few(4, 8) : few(3, 6), 160, () => { const [x, z] = spot(0.9), R = slim < 0.3 ? span(13, 20) : slim < 0.7 ? span(6, 9) : span(7, 15), T = S.T(z) + 12, a = [x - e * 6, -14, z - f * 6], b = [x + e * T, T, z + f * T]; return keil(a, b, R * 1.15, R * span(0.9, 1.7), 2); }); },
    nadeln() { const [e, f] = slope(span(0.5, 1.2)), tall = span(26, 96); tries(few(5, 14), 220, () => { const [x, z] = spot(0.85), h = tall * span(0.4, 1.1), R = span(3.6, 8) * (0.6 + h / 110); return keil([x, -14, z], [x + e * h, h, z + f * h], R, 1.6, 0.8); }); },
    zaehne() { const [e, f] = slope(span(0.3, 1)); tries(few(4, 11), 160, () => { const [x, z] = spot(0.8), T = S.T(z), l = T * span(0.25, 0.62), R = span(7, 17); return keil([x, T + 10, z], [x + e * l, T - l, z + f * l], R, 2, 0.7); }); },
    platten() { const az = Math.atan2(S.push[1], S.push[0]), lean = clamp(S.tilt * span(0.8, 1.6), 0.1, 0.95), th = span(2.4, 4.6); tries(few(3, 8), 260, () => { const [x, z] = spot(0.85), H = span(14, 52), w = span(9, 24), a = az + span(-0.15, 0.15), up = [Math.cos(a) * Math.sin(lean), Math.cos(lean), Math.sin(a) * Math.sin(lean)], side = [-Math.sin(a), 0, Math.cos(a)], n = cross(up, side), c = [x + up[0] * H * 0.8, -14 + up[1] * H, z + up[2] * H * 0.8], P = []; for (const u of [-1, -0.6, -0.2, 0.2, 0.6, 1]) for (const v of [-0.8, 0, 0.8]) P.push([0, 1, 2].map(i => c[i] + up[i] * H * u + side[i] * w * v).concat(th + w * 0.2)); return add({ k: 'platte', c, B: [side, up, n], s: [w, H, th] }, P, th + 6, th * 0.6); }); },
    boegen() { tries(few(1, 4), 420, () => { const wide = r() < 0.45, z = span(-180, -34), yaw = span(-0.75, 0.75) + (r() < 0.25 ? 1.57 : 0), d = [Math.cos(yaw), Math.sin(yaw)], R = wide ? span(62, 120) : span(17, 42), H = wide ? span(97, 128) : span(24, 74), x = S.lane(z) + (wide ? span(-20, 20) : either() * span(30, S.W(z) * 0.85)), ra = wide ? span(6, 11) : span(4, 7.5), P = []; for (let i = 0; i <= 14; i++) { const t = Math.PI * i / 14; P.push([x + d[0] * R * Math.cos(t), H * Math.sin(t), z + d[1] * R * Math.cos(t), ra]); } return add({ k: 'ring', c: [x, 0, z], d, R, H, ra, sway: span(0, 4), ph: r() * 6 }, P, ra + 6, ra * 0.5); }); },
    teller() { tries(few(5, 14), 240, () => { const z = span(-200, -16), s = either(), y = span(16, S.T(z) * 0.7), R = span(12, 27), x = S.lane(z) + S.lean * y + s * S.W(z) * Math.max(0.1, 1 - (y / S.T(z)) ** S.ey) ** (1 / S.ex), P = [[x, y, z, R * 0.85]]; return add({ k: 'scheibe', c: [x, y, z], ra: R, th: span(1.8, 4) }, P, R, 1); }); },
    streben() { tries(few(2, 6), 300, () => { const z = span(-190, -20), s = either(), y = span(40, S.T(z) * 0.8), a = [S.lane(z) + s * (S.W(z) + 6) + S.lean * y, y, z], w = z + span(-46, 46), b = [S.lane(w) + s * span(26, S.W(w) * 0.75), -14, w]; return keil(a, b, span(6, 11), span(5, 9)); }); },
  };
  const names = Object.keys(kinds), weight = names.map(() => r() ** 2 + 0.05); for (let i = few(3, 5); i > 0; i--) { let u = r() * weight.reduce((a, b) => a + b, 0), k = 0; while (k < names.length - 1 && (u -= weight[k]) > 0) k++; kinds[names[k]](); weight[k] = 0; (out.kinds ||= []).push(names[k]); } return out;
}

// ---------- Inselformen ----------
// Jedes Land ist eine Ellipse mit einer Bauart. Der Umriss (Meter vom Ufer) und die Höhe folgen daraus, das Rauschen macht Buchten. Alles bleibt flach genug zum Gehen; Höhen unter -0.6 kann man nicht mehr durchwaten
export const ARTEN = ['kuppe', 'atoll', 'sichel', 'kamm', 'zwilling', 'terrassen', 'fjord', 'archipel'];
// l: Land, (u, v): Lage im Land, wob: Buchten in m, n: Rauschen -> Höhe über dem Wasser
export function island(l, x, z, u, v, wob, n) {
  const R = l.r, d = Math.hypot(u, v), a = Math.atan2(v, u); let e = R - d - wob, k = null, y;
  if (l.kind === 'atoll' || l.kind === 'sichel') { const b = R * 0.28; e = b - Math.abs(d - R * 0.7) - wob * 0.4; const o = Math.abs(((a - l.a + 9.42478) % TAU) - Math.PI); e = Math.min(e, (o - (l.kind === 'atoll' ? 0.32 : 1.05)) * R * 0.6); k = e / b * 0.85; }
  else if (l.kind === 'kamm') { const w = v + l.bow * (u * u / R - R * 0.3); e = (1 - Math.hypot(u / R, w / (R * 0.6))) * R * 0.6 - wob * 0.45; k = e / (R * 0.6) + 0.12; }
  else if (l.kind === 'zwilling') { const p = R * 0.6 - Math.hypot(u + R * 0.42, v), q = R * 0.44 - Math.hypot(u - R * 0.54, v), h = Math.max(R * 0.3 - Math.abs(p - q), 0) / (R * 0.3); e = Math.max(p, q) + h * h * R * 0.075 - wob * 0.4; k = e / (R * 0.6) * 0.95; }
  else if (l.kind === 'fjord') { e = R * (0.7 + 0.3 * Math.cos(l.arms * (a - l.a) + 0.9 * Math.sin(d / R * 3 + l.a))) - d - wob * 0.4; k = e / (R * 0.8); }
  else if (l.kind === 'archipel') { const s = R * 0.94 - d - wob * 0.5; e = Math.max(R * 0.46 - d - wob * 0.4, Math.min(s, 15 * (n(x / 15 + l.off, 9, z / 15) - 0.06))); k = 0; if (e < 0 && s > 0) return Math.max(e * 0.45, -0.32 - 6 * smooth(9, 0, s)); } // Untiefen dazwischen, durch die man watet
  k ??= e / R; if (e <= 0) return e * 0.45; y = l.h * smooth(0, l.h * 5.5, e) + 0.5 * n(x / 12, 7, z / 12) * smooth(0, 6, e);
  if (l.kind === 'terrassen') { const f = e + 3 * n(x / 16, l.off, z / 16); for (let i = 1; i < 4; i++) y += 2.1 * smooth(i * 8, i * 8 + 4.5, f); return y; } // Stufen mit Absätzen
  return y + l.hill * smooth(0.42, 0.82, k + 0.22 * n(x / 19, l.off + 3, z / 19));
}
// Uferland an der Wand entlang und Nehrungen von Insel zu Insel. Beide dürfen mit den Inseln verwachsen, nur Fahrwasser und Lichtstrahl bleiben offen
export function coasts(seed, S, L) {
  const r = rng(hashString(seed + '|ufer')), span = (a, b) => a + (b - a) * r(), out = { banks: [], bars: [] };
  for (let i = Math.floor(span(2, 5.6)), s = r() < 0.5 ? -1 : 1; i > 0; i--, s = r() < 0.75 ? -s : s) { const len = span(60, 190), from = span(Math.min(-8, S.top - 26), -215 + Math.min(len, 150)); out.banks.push({ s, from, to: Math.max(-224, from - len), f: span(0.3, 0.68), bay: span(5, 20), wide: span(14, 34), h: span(1.6, 3.2), hill: r() < 0.6 ? span(1, 6) : 0, off: r() * 90 }); }
  const all = []; for (const a of L) for (const b of L) if (a.i < b.i) { const d = Math.hypot(a.x - b.x, a.z - b.z), sa = a.x - S.lane(a.z), sb = b.x - S.lane(b.z); if (sa * sb > 0 && d < a.r + b.r + 70) all.push([a, b, d]); }
  for (let i = Math.floor(span(0, 3.6)); i > 0 && all.length; i--) { const [a, b, d] = all.splice(r() * all.length | 0, 1)[0], q = (r() - 0.5) * d * 0.5, nx = (b.z - a.z) / d, nz = (a.x - b.x) / d, P = []; for (let k = 0; k <= 8; k++) { const t = k / 8, w = q * Math.sin(Math.PI * t); P.push([a.x + (b.x - a.x) * t + nx * w, a.z + (b.z - a.z) * t + nz * w]); } if (P.every(([x, z]) => S.way(x, z) > 27 && Math.hypot(x - S.light[0], z - S.light[1]) > 26)) out.bars.push({ P, w: span(4.5, 9), h: span(0.7, 1.6), x0: Math.min(...P.map(p => p[0])) - 30, x1: Math.max(...P.map(p => p[0])) + 30, z0: Math.min(...P.map(p => p[1])) - 30, z1: Math.max(...P.map(p => p[1])) + 30 }); }
  return out;
}
export function coastAt(C, S, x, z, n) { // Höhe von Uferland und Nehrungen an dieser Stelle
  let h = -13; for (const b of C.banks) { if (z > b.from + 24 || z < b.to - 24) continue; const d = (x - S.lane(z)) * b.s; if (d < 0) continue; const edge = Math.max(25, S.W(z) * b.f + b.bay * n(b.off, 2, z / 24) + 4 * n(x / 9, b.off, z / 9)), e = Math.min(d - edge, (b.from - z) * 0.9 + 6 * n(x / 14, 1, b.off), (z - b.to) * 0.9 + 6 * n(x / 14, 5, b.off), Math.hypot(x - S.light[0], z - S.light[1]) - 24); h = Math.max(h, e > 0 ? b.h * smooth(0, b.h * 5, e) + b.hill * smooth(b.wide * 0.3, b.wide * 1.2, e + 7 * n(x / 21, b.off + 5, z / 21)) + 0.5 * n(x / 12, 7, z / 12) * smooth(0, 6, e) : e * 0.45); }
  for (const q of C.bars) { if (x < q.x0 || x > q.x1 || z < q.z0 || z > q.z1) continue; let d = 1e9; for (let i = 1; i < q.P.length; i++) { const [ax, az] = q.P[i - 1], [bx, bz] = q.P[i], ux = bx - ax, uz = bz - az, t = clamp(((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz), 0, 1); d = Math.min(d, Math.hypot(x - ax - ux * t, z - az - uz * t)); } const e = q.w + 2.5 * n(x / 13, 3, z / 13) - d; h = Math.max(h, e > 0 ? q.h * smooth(0, 5, e) : e * 0.4); }
  return h;
}
