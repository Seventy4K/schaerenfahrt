// Deterministischer Zufall: jedes System leitet sich einen eigenen Strom aus dem Seed ab.
export function hashString(s) {
  let h = 2166136261;
  for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash2(seed, x, y) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
export function perlin(seed) {
  const r = rng(seed), p = new Uint8Array(512), gx = new Float32Array(256), gy = new Float32Array(256);
  for (let i = 0; i < 256; i++) { p[i] = i; const a = r() * Math.PI * 2; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
  for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; const t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 256; i++) p[i + 256] = p[i];
  const f = t => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y) => {
    const X = Math.floor(x), Y = Math.floor(y), dx = x - X, dy = y - Y, a = X & 255, b = Y & 255;
    const g = (i, j, u, v) => { const k = p[p[(a + i) & 255] + ((b + j) & 255)]; return gx[k] * u + gy[k] * v; };
    const u = f(dx), v = f(dy);
    const n0 = g(0, 0, dx, dy), n1 = g(1, 0, dx - 1, dy), n2 = g(0, 1, dx, dy - 1), n3 = g(1, 1, dx - 1, dy - 1);
    return 1.45 * ((n0 + u * (n1 - n0)) * (1 - v) + (n2 + u * (n3 - n2)) * v);
  };
}
export const fbm = (n, x, y, oct = 4, gain = 0.5) => {
  let a = 1, s = 0, t = 0;
  for (let i = 0; i < oct; i++) { s += a * n(x, y); t += a; a *= gain; x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; }
  return s / t;
};
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
