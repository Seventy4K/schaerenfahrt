// Wandelsturm: umrundet den Außenring in einer festen Zeit und erzeugt das Land hinter sich neu. Reine Logik ohne Grafik.
// Alles hängt nur von Seed und Zeit ab. Der Ring ist eine Schraube: "u" zählt Abschnitte fortlaufend über alle Umläufe,
// Abschnitt s hat seinen eigenen Seed und geht weich in s-1 und s+1 über. Die einzige Naht liegt daher immer unter dem Sturm.
import data from '../data/storm.json'; import sea from '../data/sealife.json';
import world_ from '../data/world.json';
import { hashString, rng, perlin, fbm, clamp, lerp, smooth, hash2 } from './noise.js';
import { digPools, poolObject, biomes } from './biomes.js';
import { landField, landHeight, seaFloor, rimMask, shoreMin, scatter, RING_FROM, distanceTo, components, erode, talus } from './worldgen.js';
const TAU = Math.PI * 2, S = data.sectors, Q = data.slices, TURN = S * Q, mod = (a, n) => ((a % n) + n) % n, KINDS = sea.flotsam.kinds;
export const ID0 = 1000000; // Kennungen im Ring: ID0 + Abschnitt * 4096 + Nummer
const near = (r, x) => x + Math.round((r - x) / S) * S; // Winkel x (in Abschnitten) auf den Umlauf legen, der r am nächsten ist

export class Wandelsturm {
  constructor(world) {
    this.world = world; this.data = data; this.seed = hashString(world.seed + '/wandel'); const { N, half, cell, start } = world, { core } = world;
    this.u0 = mod(Math.atan2(start.z, start.x) / TAU * S, S) + data.startTurn * S; // beginnt ein gutes Stück vom Steg entfernt
    this.r0 = core + data.inner; this.r1 = world.radius - data.outer; this.applied = null; this.live = new Map(); // Platz im Kreis -> { s, i }
    // Rasterpunkte des Rings nach Scheiben sortiert
    const count = new Int32Array(TURN + 1), slot = new Int32Array(N * N).fill(-1);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = -half + i * cell, z = -half + j * cell, r = Math.hypot(x, z); if (r <= core + data.blend[0] || r > world.radius + 8) continue; const p = this.slotOf(x, z); slot[j * N + i] = p; count[p + 1]++; }
    for (let p = 0; p < TURN; p++) count[p + 1] += count[p]; const fill = count.slice(), cells = this.cells = new Int32Array(count[TURN]); for (let k = 0; k < N * N; k++) if (slot[k] >= 0) cells[fill[slot[k]]++] = k; this.from = count;
    this.hn = perlin(this.seed + 21); this.cn = perlin(this.seed + 22); this.fn = perlin(this.seed + 41); this.dn = perlin(this.seed + 62); this.fields = new Map(); this.raws = new Map(); this.tasks = new Map(); this.done = new Map();
  }
  // ---------- Lage ----------
  uOf(x, z) { return mod(Math.atan2(z, x) / TAU * S, S); }
  slotOf(x, z) { return Math.min(TURN - 1, (this.uOf(x, z) * Q) | 0); }
  uAt(t) { return this.u0 + t / data.period * S; }
  at(t) { const a = this.uAt(t) / S * TAU, c = Math.cos(a), s = Math.sin(a), r = (this.r0 + this.r1) / 2; return { x: c * r, z: s * r, ax: c * this.r0, az: s * this.r0, bx: c * this.r1, bz: s * this.r1, angle: Math.atan2(s, c), turn: Math.floor(this.uAt(t) / S) }; }
  // Abstand zur Mittellinie des Sturms, die quer über den Ring reicht
  distance(x, z, t) { const a = this.uAt(t) / S * TAU, c = Math.cos(a), s = Math.sin(a), l = clamp(x * c + z * s, this.r0, this.r1); return Math.hypot(x - c * l, z - s * l); }
  // Sekunden, bis die Mittellinie über diesen Ort zieht
  eta(x, z, t) { return mod(this.uOf(x, z) - this.uAt(t), S) / S * data.period; }
  damageAt(d) { return d >= data.hurtAt ? 0 : lerp(data.damage[1], data.damage[0], clamp((d - data.killAt) / (data.hurtAt - data.killAt), 0, 1)); }

  // ---------- Gelände ----------
  field(s) { let f = this.fields.get(s); if (!f) { this.fields.set(s, f = landField(hash2(this.seed, s, 1) * 2 ** 31 | 0)); f.bias = data.landBias + (hash2(this.seed, s, 2) - 0.5) * 0.16; if (this.fields.size > 8) this.fields.delete(this.fields.keys().next().value); } return f; }
  // Mischung an der Abschnittsgrenze: [anderer Abschnitt, dessen Anteil]
  mixAt(s, u) { const f = u - s, o = data.overlap; if (f < o) return [s - 1, 0.5 - 0.5 * clamp(f / o, -1, 1)]; if (f > 1 - o) return [s + 1, 0.5 - 0.5 * clamp((1 - f) / o, -1, 1)]; return [s, 0]; }
  landAt(x, z, u) { const s = Math.floor(u), [o, q0] = this.mixAt(s, u), a = this.field(s), va = a(x, z) + a.bias; if (!q0) return va; const q = smooth(0, 1, q0), b = this.field(o), vb = b(x, z) + b.bias; return (va * (1 - q) + vb * q) / Math.sqrt((1 - q) ** 2 + q * q); }

  // Rohes Gelände eines Abschnitts samt Rand, auf einem quadratischen Ausschnitt des Weltrasters
  raw(s) { return this.raws.get(s) || this.finish('r', s); }
  sector(s) { return this.done.get(s) || this.finish('s', s); }
  // Beides läuft in kleinen Schritten, damit es sich auf viele Bilder verteilen lässt. finish rechnet sofort zu Ende.
  task(kind, s) { const k = kind + s; let g = this.tasks.get(k); if (!g) this.tasks.set(k, g = kind === 'r' ? this.rawSteps(s) : this.sectorSteps(s)); return g; }
  finish(kind, s) { const g = this.task(kind, s); let r; do r = g.next(); while (!r.done); this.tasks.delete(kind + s); return r.value; }
  *rawSteps(s) {
    let P; const w = this.world, { N, cell, half, core } = w, B = w.base, pad = 0.36, R0 = core - 60, R1 = w.radius + 12; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let k = 0; k <= 24; k++) { const a = (s - pad + (1 + 2 * pad) * k / 24) / S * TAU; for (const r of [R0, R1]) { x0 = Math.min(x0, Math.cos(a) * r); x1 = Math.max(x1, Math.cos(a) * r); z0 = Math.min(z0, Math.sin(a) * r); z1 = Math.max(z1, Math.sin(a) * r); } }
    const n = Math.min(N, Math.ceil(Math.max(x1 - x0, z1 - z0) / cell) + 3), i0 = clamp(Math.floor((x0 + half) / cell), 0, N - n), j0 = clamp(Math.floor((z0 + half) / cell), 0, N - n), L = n * n, land = new Uint8Array(L), H = new Float32Array(L), U = new Float32Array(L);
    const { hn, cn } = this, [b0, b1] = data.blend, X = k => -half + (i0 + k % n) * cell, Z = k => -half + (j0 + ((k / n) | 0)) * cell;
    for (let k = 0; k < L; k++) { if (k % 3000 === 2999) yield; const x = X(k), z = Z(k), r = Math.hypot(x, z), g = (j0 + ((k / n) | 0)) * N + i0 + k % n; U[k] = near(s + 0.5, this.uOf(x, z)); if (r > w.radius) continue; if (r <= core) { land[k] = B.land[g]; continue; } if (U[k] < s - pad || U[k] > s + 1 + pad) continue;
      const q = smooth(core + 5, core + b1 + 25, r), f = q < 1 ? B.f[g] : 0; land[k] = lerp(f, this.landAt(x, z, U[k]) - rimMask(r), q) > B.th ? 1 : 0; }
    yield; const isl = components(n, k => land[k]); for (let k = 0; k < L; k++) if (land[k] && isl.sizes[isl.label[k]] < 9) land[k] = 0;
    yield; const toSea = distanceTo(land, 0, n); yield; const toLand = distanceTo(land, 1, n); yield;
    // Einzelne Berge mitten im Abschnitt, damit sie nie über die Grenze ragen
    const r = rng(hash2(this.seed, s, 3) * 2 ** 31 | 0), peaks = [], want = data.peaks[0] + (r() * (data.peaks[1] - data.peaks[0] + 1) | 0);
    for (let t = 0; t < 260 && peaks.length < want; t++) { const u = s + 0.3 + r() * 0.4, d = core + 130 + r() * 150, a = u / S * TAU, x = Math.cos(a) * d, z = Math.sin(a) * d, i = Math.round((x + half) / cell) - i0, j = Math.round((z + half) / cell) - j0; if (i < 0 || j < 0 || i >= n || j >= n) continue; const k = j * n + i, l = toSea[k] * cell; if (l < 26 || peaks.some(p => Math.hypot(p.x - x, p.z - z) < 110)) continue; peaks.push({ x, z, h: lerp(...data.peakHeight, r()) * Math.min(1, l / 60), R: Math.min(82, l * 1.2 + 12) }); }
    let dry = 0; for (let k = 0; k < L; k++) { if (k % 4000 === 3999) yield; if (U[k] < s - 0.26 || U[k] > s + 1.26) { H[k] = -20; continue; } const x = X(k), z = Z(k); if (Math.hypot(x, z) < core - 30) { H[k] = -20; continue; } if (!land[k]) { H[k] = seaFloor(hn, x, z, toLand[k] * cell - 1.5); continue; } dry++; const l = toSea[k] * cell - 1.5; let h = landHeight(hn, cn, x, z, l);
      for (const p of peaks) { const wx = x + 14 * hn(x / 40, z / 40), wz = z + 14 * hn(x / 40 + 50, z / 40), d = Math.hypot(wx - p.x, wz - p.z) / p.R; if (d >= 1) continue; const a = Math.atan2(wz - p.z, wx - p.x), rib = 0.82 + 0.3 * (1 - Math.abs(cn(Math.cos(a) * 1.7 + p.x, Math.sin(a) * 1.7 + d * 0.7))); h += p.h * Math.pow(1 - d, 1.25) * lerp(1, rib, smooth(0, 0.25, d)) * smooth(4, 45, l); }
      H[k] = h; }
    for (let q = 0; q < 6; q++) { yield; erode(H, n, cell, hash2(this.seed, s, 10 + q) * 2 ** 31 | 0, dry * 0.075 | 0); } yield; talus(H, n, 3.6, 6);
    for (let k = 0; k < L; k++) { const lo = shoreMin(toSea[k] * cell - 1.5); if (land[k] ? H[k] < lo : H[k] > -0.2) H[k] = land[k] ? lo : -0.2; }
    P = { s, n, i0, j0, H, U }; this.raws.set(s, P); if (this.raws.size > 5) this.raws.delete(this.raws.keys().next().value); return P;
  }
  // Fertiger Abschnitt: Gelände mit den Nachbarn und dem festen Kern verschmolzen, dazu alles, was darauf steht
  *sectorSteps(s) {
    let D; const w = this.world, { N, cell, half, core } = w, B = w.base, P = this.raw(s), { n, i0, j0, U } = P, H = P.H.slice(), F = new Float32Array(n * n), M = new Float32Array(n * n), Y = new Float32Array(n * n), O = new Float32Array(n * n), BR = biomes.ring, [b0, b1] = data.blend, fth = 0.5 - data.forestShare;
    for (let k = 0; k < n * n; k++) { if (k % 3000 === 2999) yield;
      const i = i0 + k % n, j = j0 + ((k / n) | 0), g = j * N + i, x = -half + i * cell, z = -half + j * cell, r = Math.hypot(x, z), u = U[k]; if (r <= core + b0) { H[k] = B.H[g]; F[k] = B.forest[g]; M[k] = B.moisture[g]; Y[k] = B.dry[g]; O[k] = B.moor[g]; continue; } if (u < s - 0.06 || u > s + 1.06) continue;
      if (r <= w.radius + 8) { const [o, q] = this.mixAt(s, u); if (q) { const V = this.raw(o), a = i - V.i0, b = j - V.j0; if (a >= 0 && b >= 0 && a < V.n && b < V.n) H[k] = lerp(H[k], V.H[b * V.n + a], smooth(0, 1, q)); } }
      // Wald: bodenfestes Rauschen, je Umlauf verschoben (drittes Maß über die Schraube, daher ohne Naht)
      const e = u * 0.21, m = clamp(0.5 + 0.55 * fbm(this.fn, x / 210 + e, z / 210 - e * 0.7, 3), 0, 1), f = smooth(-0.09, 0.09, fbm(this.fn, x / 150 - e * 0.8 + 40, z / 150 + e, 3) + 0.6 * fth * -1), q = smooth(core + b0, core + b1, r);
      const d = 1 - smooth(...BR.dry, m); H[k] = lerp(B.H[g], H[k], q); F[k] = lerp(B.forest[g], f * (1 - d), q); M[k] = lerp(B.moisture[g], m, q); Y[k] = lerp(B.dry[g], d, q); O[k] = lerp(B.moor[g], smooth(...BR.wet, m), q);
    }
    yield; // Moor nur, wo es flach und niedrig ist
    for (let j = 0; j < n; j++) { if (j % 24 === 23) yield; for (let i = 0; i < n; i++) { const k = j * n + i; if (O[k] <= 0 || Math.hypot(-half + (i0 + i) * cell, -half + (j0 + j) * cell) <= core + b0) continue; const a = Math.max(0, i - 4), b = Math.min(n - 1, i + 4), c = Math.max(0, j - 4), d = Math.min(n - 1, j + 4), sl = Math.hypot(H[j * n + b] - H[j * n + a], H[d * n + i] - H[c * n + i]) / (8 * cell); O[k] *= (1 - smooth(0.1, 0.24, sl)) * (1 - smooth(9, 15, H[k])) * smooth(1.1, 2, H[k]); Y[k] *= 1 - O[k]; F[k] *= 1 - O[k]; } }
    yield; D = { s, n, i0, j0, H, F, M, Y, O }; this.populate(D); this.done.set(s, D); if (this.done.size > 4) this.done.delete(this.done.keys().next().value); return D;
  }
  populate(D) {
    const w = this.world, { cell, half, core } = w, { s, n, i0, j0, H, F, Y, O } = D, ox = -half + i0 * cell, oz = -half + j0 * cell, r = rng(hash2(this.seed, s, 5) * 2 ** 31 | 0);
    const heightAt = (x, z) => { const u = (x - ox) / cell, v = (z - oz) / cell, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i > n - 2 || j > n - 2) return -40; const a = u - i, b = v - j, k = j * n + i, p = H[k + 1], q = H[k + n]; return a + b <= 1 ? H[k] + a * (p - H[k]) + b * (q - H[k]) : H[k + n + 1] + (1 - a) * (q - H[k + n + 1]) + (1 - b) * (p - H[k + n + 1]); };
    const kOf = (x, z) => clamp(Math.round((z - oz) / cell), 1, n - 2) * n + clamp(Math.round((x - ox) / cell), 1, n - 2), slope = k => Math.hypot(H[k + 1] - H[k - 1], H[k + n] - H[k - n]) / (2 * cell), mine = (x, z) => Math.floor(near(s + 0.5, this.uOf(x, z))) === s, R = (x, z) => Math.hypot(x, z);
    const slice = (x, z) => s * Q + Math.min(Q - 1, (near(s + 0.5, this.uOf(x, z)) - s) * Q | 0), id = ID0 + s * 4096;
    // Tümpel nur weit genug im Abschnitt, damit keiner über die Grenze zum Nachbarn ragt
    const X = k => ox + (k % n) * cell, Z = k => oz + ((k / n) | 0) * cell, deep = (x, z, pad) => { const u = near(s + 0.5, this.uOf(x, z)) - s, m = 0.03 + pad / R(x, z) / TAU * S; return u > m && u < 1 - m && R(x, z) > core + data.blend[1] + pad && R(x, z) < w.edge - 40; }, bog = []; for (let k = 0; k < n * n; k++) if (O[k] > 0.6 && H[k] > 1.2 && deep(X(k), Z(k), 0)) bog.push(k);
    const pools = digPools({ H, n, cell, r: rng(hash2(this.seed, s, 7) * 2 ** 31 | 0), X, Z, heightAt, cells: bog, max: biomes.ring.pools, ok: (x, z, d) => deep(x, z, d + 7) });
    const objects = D.objects = [], or = rng(hash2(this.seed, s, 6) * 2 ** 31 | 0), sp = world_.treeSpacing;
    scatter({ x0: ox + sp, x1: ox + (n - 2) * cell, z0: oz + sp, z1: oz + (n - 2) * cell, or, dn: this.dn, heightAt, at: (x, z) => { const k = kOf(x, z); return { f: F[k], sl: slope(k), wet: O[k] > 0.3 && pools.some(p => Math.hypot(p.x - x, p.z - z) < p.r + 0.6), dry: Y[k], moor: O[k] }; }, skip: (x, z) => R(x, z) <= core + RING_FROM || R(x, z) > w.radius || !mine(x, z),
      add: (type, x, z, sc, rad) => objects.push({ id: id + objects.length, type, x, y: heightAt(x, z), z, s: sc, rot: or() * TAU, r: rad, slice: slice(x, z) }) });
    for (const p of pools) objects.push({ ...poolObject(p), id: id + objects.length, rot: 0, slice: slice(p.x, p.z) });
    const pick = (tries, ok) => { for (let t = 0; t < tries; t++) { const a = (s + r()) / S * TAU, d = Math.sqrt(lerp((core + 45) ** 2, (w.edge - 45) ** 2, r())), x = Math.cos(a) * d, z = Math.sin(a) * d; if (ok(x, z, heightAt(x, z))) return [x, z]; } return null; }, far = (l, x, z, d) => l.every(o => Math.hypot(o.x - x, o.z - z) >= d);
    const foes = D.foes = []; for (let i = 0; i < data.enemies; i++) { const q = pick(220, (x, z, h) => h > 1.6 && slope(kOf(x, z)) < 0.55 && (F[kOf(x, z)] > 0.35 || Y[kOf(x, z)] > 0.5 || O[kOf(x, z)] > 0.5) && far(foes, x, z, data.enemyGap)); if (q) foes.push({ i: id + i, x: q[0], z: q[1], type: r() < 0.42 ? 'dornspucker' : 'wurzling', slice: slice(...q) }); }
    // Meer: Wrack, Riff und Treibgut, wie sie core/sealife.js kennt
    const wrecks = D.wrecks = [], reefs = D.reefs = [], flotsam = D.flotsam = [], open = (x, z, d, y) => { let c = 0; for (let k = 0; k < 16; k++) if (heightAt(x + Math.cos(k * 0.3927) * d, z + Math.sin(k * 0.3927) * d) < y) c++; return c; };
    if (r() < data.wrecks) { const q = pick(1500, (x, z, h) => h < -1 && h > -2.8 && open(x, z, 14, -2.6) >= 4); if (q) { const [x, z] = q; let a = 0, best = 0; for (let k = 0; k < 16; k++) { const b = k / 16 * TAU, y = heightAt(x + Math.cos(b) * 14, z + Math.sin(b) * 14); if (y < best) { best = y; a = b; } } wrecks.push({ id: `w${s}`, x, z, y: heightAt(x, z), rot: -a + (r() - 0.5) * 0.9, roll: (r() < 0.5 ? -1 : 1) * (0.2 + r() * 0.22), pitch: (r() - 0.5) * 0.16, looted: false, slice: slice(x, z) }); } }
    if (r() < data.reefs) { const q = pick(900, (x, z, h) => h < -2.5 && h > -9 && open(x, z, 32, -2) >= 11 && far(wrecks, x, z, 45)); if (q) { const [x, z] = q, m = 6 + (r() * 5 | 0), dir = r() * TAU, rocks = []; for (let i = 0; i < m; i++) { const a = (i / (m - 1) - 0.5) * 24 + (r() - 0.5) * 4, b = (r() - 0.5) * 9, o = { x: x + Math.cos(dir) * a - Math.sin(dir) * b, z: z + Math.sin(dir) * a + Math.cos(dir) * b, r: 1.2 + r() * 1.7, top: i % 3 === 0 ? -0.15 - r() * 0.35 : 0.5 + r() * 1.9, seed: r() }; o.base = heightAt(o.x, o.z); if (o.base <= -1) rocks.push(o); } if (rocks.length) reefs.push({ x, z, rocks, slice: slice(x, z) }); } }
    for (let i = 0; i < data.flotsam; i++) { const q = pick(300, (x, z, h) => h < -3 && open(x, z, 7, -2.5) === 16 && far(flotsam, x, z, 30)); if (q) flotsam.push({ kind: KINDS[r() * KINDS.length | 0], x: q[0], z: q[1], hx: q[0], hz: q[1], rot: r() * TAU, ph: r() * TAU, vx: 0, vz: 0, gone: 0, slice: slice(...q) }); }
  }

  // ---------- Ablauf ----------
  // Bringt die Welt auf den Stand zur Zeit t. Liefert null oder { lo, hi, all, box:[i0,i1,j0,j1], sectors:Set, live(slice) } für die Darstellung
  sync(t) {
    const hi = Math.floor(this.uAt(t) * Q), was = this.applied; if (hi === was) return null; const jump = was === null || hi < was || hi - was >= TURN, lo = jump ? hi - TURN : was, w = this.world, { N, H, forest, dry, moor, moisture, river, flow } = w; let i0 = N, i1 = 0, j0 = N, j1 = 0; const sectors = new Set();
    for (let q = lo; q < hi; q++) { const p = mod(q, TURN), s = Math.floor(q / Q), D = this.sector(s); sectors.add(s);
      for (let c = this.from[p]; c < this.from[p + 1]; c++) { const g = this.cells[c], i = g % N, j = (g / N) | 0, k = (j - D.j0) * D.n + i - D.i0; H[g] = D.H[k]; forest[g] = D.F[k]; dry[g] = D.Y[k]; moor[g] = D.O[k]; moisture[g] = D.M[k]; river[g] = 0; flow[g] = 0; if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j; } }
    this.applied = hi; const objects = [], foes = [], wrecks = [], reefs = [], flotsam = [], take = (l, o) => { for (const x of o) if (x.slice >= lo && x.slice < hi) l.push(x); };
    for (const s of sectors) { const D = this.sector(s); take(objects, D.objects); take(foes, D.foes); take(wrecks, D.wrecks); take(reefs, D.reefs); take(flotsam, D.flotsam); }
    return { lo, hi, jump, box: [i0, i1, j0, j1], objects, foes, wrecks, reefs, flotsam, live: q => q >= hi - TURN && q < hi, swept: (x, z) => { if (Math.hypot(x, z) <= w.core + data.blend[0]) return false; if (jump) return true; const p = this.slotOf(x, z); return mod(p - lo, TURN) < hi - lo; } };
  }
  // Kommenden Abschnitt vorausrechnen, je Aufruf höchstens etwa ms Millisekunden
  prepare(t, ms = 4) {
    const s = Math.floor(this.uAt(t) + 0.4); if (this.done.has(s)) return false; const k = [s, s - 1, s + 1].find(k => !this.raws.has(k)), kind = k === undefined ? 's' : 'r', id = k ?? s, g = this.task(kind, id), t0 = performance.now();
    do { if (g.next().done) { this.tasks.delete(kind + id); break; } } while (performance.now() - t0 < ms); return true;
  }
}
