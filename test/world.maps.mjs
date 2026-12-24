// node test/world.maps.mjs ziel.png seed1 seed2 …  – Übersichtskarten (Höhe schattiert | Biome/Flüsse/Orte) als PNG
import { build } from 'esbuild'; import zlib from 'node:zlib'; import fs from 'node:fs';
const out = '/tmp/w/wm.mjs'; await build({ entryPoints: ['src/core/worldgen.js'], bundle: true, format: 'esm', outfile: out, logLevel: 'error' });
const { generateWorld } = await import(out); const [file, ...seeds] = process.argv.slice(2), N = 673, cols = Math.min(4, seeds.length), rows = Math.ceil(seeds.length / cols), W = cols * N, Hh = rows * N, px = Buffer.alloc(W * Hh * 3);
seeds.forEach((s, n) => {
  const w = generateWorld(s), H = w.H, ox = (n % cols) * N, oy = ((n / cols) | 0) * N, set = (i, j, c) => { if (i < 0 || j < 0 || i >= N || j >= N) return; const k = ((oy + j) * W + ox + i) * 3; for (let q = 0; q < 3; q++) px[k + q] = Math.max(0, Math.min(255, c[q])); };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, h = H[k]; let c;
    if (h <= 0) { const d = Math.min(1, -h / 28); c = [110 - 85 * d, 160 - 95 * d, 180 - 80 * d]; if (h > -4) c = [140, 185, 190]; }
    else { const f = w.forest[k], hi = Math.min(1, Math.max(0, (h - 35) / 35)), sh = 1 + ((H[Math.min(k + 1, N * N - 1)] - H[Math.max(0, k - 1)]) + (H[Math.min(N * N - 1, k + N)] - H[Math.max(0, k - N)])) * 0.07; c = [150 - 90 * f, 175 - 75 * f, 85 - 25 * f].map((v, q) => (v * (1 - hi) + [190, 185, 178][q] * hi) * sh); const y = w.dry?.[k] || 0, m = w.moor?.[k] || 0; c = c.map((v, q) => (v * (1 - y) + [225, 170, 75][q] * sh * y) * (1 - m) + [95, 75, 110][q] * sh * m); if (h < 1.1) c = [225, 210, 160]; }
    set(i, j, c);
  }
  const P = (x, z) => [Math.round((x + 1008) / 3), Math.round((z + 1008) / 3)], dot = (x, z, r, c) => { const [a, b] = P(x, z); for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) if (u * u + v * v <= r * r) set(a + u, b + v, c); };
  for (const r of w.rivers) for (const p of r.points) dot(p[0], p[2], 0, [30, 90, 200]);
  for (const o of w.objects) if (o.type === 'tuempel') dot(o.x, o.z, 1, [20, 220, 220]); else if (o.type === 'gerippe') dot(o.x, o.z, 3, [255, 255, 255]);
  for (const e of w.enemySpawns) dot(e.x, e.z, 1, [200, 30, 30]); for (const r of w.runes) dot(r.x, r.z, 4, [255, 60, 255]); dot(w.start.x, w.start.z, 4, [255, 255, 0]);
  for (let d = 0; d < 40; d++) set(30 + Math.round(Math.cos(w.windDir) * d * .6), 30 + Math.round(Math.sin(w.windDir) * d * .6), d > 32 ? [255, 80, 0] : [255, 255, 255]);
});
const raw = Buffer.alloc((W * 3 + 1) * Hh); for (let y = 0; y < Hh; y++) px.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3);
const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1; } return ~c >>> 0; };
const ch = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), e = Buffer.alloc(4); l.writeUInt32BE(d.length); e.writeUInt32BE(crc(b)); return Buffer.concat([l, b, e]); };
const ih = Buffer.alloc(13); ih.writeUInt32BE(W); ih.writeUInt32BE(Hh, 4); ih[8] = 8; ih[9] = 2;
fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', ih), ch('IDAT', zlib.deflateSync(raw)), ch('IEND', Buffer.alloc(0))]));
