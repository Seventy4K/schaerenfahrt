// Segeltuch: Muster, Zeichen und Webspuren als Textur (u vom Mast zum Ende, v von unten nach oben).
import * as THREE from 'three';
import { rng } from '../core/noise.js'; import { light, pick } from '../core/shipstyle.js';
const TAU = Math.PI * 2;

// Zeichen in einem Feld 100 x 100, y nach unten. cut() schneidet Linien und Flächen wieder heraus.
const fill = (g, d) => g.fill(new Path2D(d));
const line = (g, d, w) => { g.lineWidth = w; g.stroke(new Path2D(d)); };
const cut = (g, f) => { g.save(); g.globalCompositeOperation = 'destination-out'; f(); g.restore(); };
const dot = (g, x, y, r, q = r, a = 0) => { g.beginPath(); g.ellipse(x, y, r, q, a, 0, TAU); g.fill(); };
const both = (g, f) => { f(); g.save(); g.translate(100, 0); g.scale(-1, 1); f(); g.restore(); };
export const EMBLEMS = {
  rabe(g) {
    fill(g, 'M4 84 L24 62 C27 42 40 29 55 26 C58 14 74 9 83 19 L98 27 L83 31 C83 44 77 58 64 67 C55 73 45 74 37 73 L10 92 L15 82 Z'); line(g, 'M53 70 L52 88 M52 88 L62 92 M52 88 L44 93 M62 66 L64 84 M64 84 L74 88 M64 84 L57 89', 3.4);
    cut(g, () => { dot(g, 75, 21, 2.4); line(g, 'M28 65 C40 63 54 56 62 40 M33 71 C46 70 60 62 69 47 M36 56 C44 52 50 46 54 38', 2.4); });
  },
  wal(g) {
    fill(g, 'M4 58 C4 38 24 28 44 32 C62 36 70 52 80 48 C85 45 85 36 80 26 C74 25 68 20 67 12 C76 11 83 15 87 21 C90 13 95 9 100 9 C101 18 97 25 90 28 C95 44 94 64 78 72 C58 82 28 82 14 74 C7 70 4 65 4 58 Z'); fill(g, 'M40 74 C42 84 50 91 60 92 C60 84 56 77 52 72 Z');
    cut(g, () => { dot(g, 21, 53, 2.6); line(g, 'M5 63 C16 65 26 63 33 58 M12 71 C24 72 38 70 48 65 M22 76 C34 77 48 75 58 70', 2.2); }); line(g, 'M27 27 C27 20 23 16 17 16 M30 27 C30 18 35 13 41 14', 3.2);
  },
  hirsch(g) {
    both(g, () => { fill(g, 'M50 50 L42 50 C38 46 30 45 24 49 C28 57 35 59 40 58 L42 74 C43 86 46 93 50 94 Z'); line(g, 'M44 50 C40 40 30 38 24 30 C19 23 20 14 23 6 M31 36 C22 37 14 33 9 25 M22 24 C16 22 12 17 11 11 M37 41 C40 33 39 25 35 18', 5); });
    cut(g, () => both(g, () => { fill(g, 'M43 61 L47.5 64 L43.5 66 Z'); })); cut(g, () => fill(g, 'M46 84 L54 84 L50 89 Z'));
  },
  schlange(g) { // Kopf links, drei Bögen über der Wasserlinie
    line(g, 'M23 72 C23 55 26 44 21 34 C17 26 10 27 7 31', 9); fill(g, 'M26 22 C18 15 8 18 1 29 L9 33 L4 38 C12 41 24 38 28 31 Z'); fill(g, 'M22 22 L34 11 L31 27 Z'); line(g, 'M34 72 C34 42 56 42 56 72', 9); line(g, 'M65 72 C65 52 80 52 80 72', 8); line(g, 'M87 72 C87 60 91 54 97 49', 5); fill(g, 'M91 53 L99 40 L100 54 Z');
    fill(g, 'M41 50 L45 38 L50 50 Z'); fill(g, 'M69 58 L73 47 L77 58 Z'); cut(g, () => dot(g, 15, 25, 2)); line(g, 'M2 82 C10 76 18 76 26 82 C34 88 42 88 50 82 C58 76 66 76 74 82 C82 88 90 88 98 82', 4);
  },
  tatze(g) { fill(g, 'M50 48 C66 48 80 60 80 74 C80 86 70 90 62 87 C54 84 46 84 38 87 C30 90 20 86 20 74 C20 60 34 48 50 48 Z'); for (const [x, y, r, q, a] of [[17, 46, 7.5, 11, -0.5], [37, 30, 8.5, 12.5, -0.15], [63, 30, 8.5, 12.5, 0.15], [83, 46, 7.5, 11, 0.5]]) dot(g, x, y, r, q, a); fill(g, 'M6 32 L8 19 L15 31 Z'); fill(g, 'M30 15 L34 2 L40 14 Z'); fill(g, 'M60 14 L66 2 L70 15 Z'); fill(g, 'M85 31 L92 19 L94 32 Z'); },
  esche(g) {
    line(g, 'M50 90 L50 34', 8); both(g, () => { line(g, 'M50 60 C42 52 32 54 24 46 M50 50 C44 40 36 38 34 28 M50 44 C49 34 47 26 44 18 M31 51 C24 54 18 54 13 50', 4); line(g, 'M50 82 C40 84 34 92 22 90 M48 86 C44 92 42 96 36 98', 4.4);
      for (const [x, y, a] of [[24, 40, 0.5], [16, 45, 1.2], [10, 53, 1.8], [30, 22, 0.2], [38, 22, -0.4], [26, 30, 0.7], [42, 11, 0.1], [34, 35, -0.7], [22, 57, 2.4], [46, 26, -0.5]]) dot(g, x, y, 4.6, 7.4, a); }); dot(g, 50, 8, 4.4, 7.4);
  },
  lachs(g) { // springt
    fill(g, 'M10 52 C22 26 52 16 74 34 C80 40 84 48 85 56 L98 64 L84 68 L78 84 L72 66 C62 50 50 48 38 54 C28 60 18 60 10 52 Z'); fill(g, 'M44 26 L58 12 L60 28 Z'); fill(g, 'M38 53 L42 68 L51 51 Z'); cut(g, () => { dot(g, 21, 47, 2.5); line(g, 'M31 34 C35 42 35 50 31 57', 2.4); for (const [x, y] of [[43, 34], [52, 32], [61, 36], [68, 43], [49, 42], [58, 45], [74, 52]]) dot(g, x, y, 1.9); });
    line(g, 'M8 82 C16 76 24 76 32 82 C40 88 48 88 56 82', 4); line(g, 'M24 94 C32 88 40 88 48 94 C56 100 64 100 72 94', 4);
  },
  mond(g) { fill(g, 'M8 22 C10 50 28 68 50 68 C72 68 90 50 92 22 C82 38 68 45 50 45 C32 45 18 38 8 22 Z'); line(g, 'M6 82 C16 75 26 75 36 82 C46 89 56 89 66 82 C76 75 86 75 95 81 M26 95 C34 90 42 90 50 95 C58 100 66 100 74 95', 4.4); dot(g, 50, 22, 5); }, // liegt wie ein Boot überm Wasser
  woge(g) { fill(g, 'M2 80 C22 78 26 60 34 44 C42 26 62 16 80 24 C93 30 97 45 90 55 C84 63 72 62 69 53 C67 46 72 40 78 42 C75 33 62 33 57 44 C50 60 62 76 98 80 L98 86 L2 86 Z'); cut(g, () => line(g, 'M16 79 C32 74 36 58 43 45 C48 36 56 29 66 28 M34 80 C42 74 44 62 49 51', 2.6)); line(g, 'M6 95 C20 90 32 90 46 95 C60 100 76 100 94 94', 4); },
  aexte(g) { both(g, () => { line(g, 'M80 94 L26 20', 5.6); fill(g, 'M25 29 L36 21 C36 12 32 6 25 2 C22 14 14 24 2 29 C8 34 17 35 25 29 Z'); }); cut(g, () => line(g, 'M46 55 L51 62', 1.6)); },
};

const MUSTER = { // Fläche S x S in Farbe A füllen, B ist schon da
  uni(g, S) { g.fillRect(0, 0, S, S); }, laengs(g, S) { for (let i = 1; i < 7; i += 2) g.fillRect(i * S / 7, 0, S / 7, S); }, quer(g, S) { for (let i = 0; i < 7; i += 2) g.fillRect(0, i * S / 7, S, S / 7); }, halb(g, S) { g.fillRect(0, 0, S / 2, S); },
  schraeg(g, S) { g.beginPath(); g.moveTo(0, 0); g.lineTo(S, 0); g.lineTo(0, S); g.fill(); }, viertel(g, S) { g.fillRect(0, 0, S / 2, S / 2); g.fillRect(S / 2, S / 2, S / 2, S / 2); }, schach(g, S) { const q = S / 6; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) if ((i + j) % 2) g.fillRect(i * q, j * q, q, q); },
  rauten(g, S) { const q = S / 5; for (let i = -1; i < 6; i++) for (let j = 0; j < 5; j++) { const x = (i + 0.5) * q, y = (j + 0.5) * q; g.beginPath(); g.moveTo(x, y - q / 2); g.lineTo(x + q / 2, y); g.lineTo(x, y + q / 2); g.lineTo(x - q / 2, y); g.fill(); } },
  zacken(g, S) { const q = S / 6; for (const y of [0.02, 0.36, 0.7]) { g.beginPath(); for (let i = 0; i <= 12; i++) g.lineTo(i * q / 2, (y + (i % 2 ? 0 : 0.11)) * S); for (let i = 12; i >= 0; i--) g.lineTo(i * q / 2, (y + 0.15 + (i % 2 ? 0 : 0.11)) * S); g.fill(); } },
  borte(g, S) { const b = S * 0.13, q = S / 14; g.fillRect(0, 0, S, S); g.save(); g.globalCompositeOperation = 'destination-out'; g.fillRect(b, b, S - 2 * b, S - 2 * b); for (let i = 0; i < 14; i++) for (const [x, y] of [[(i + 0.5) * q, b / 2], [(i + 0.5) * q, S - b / 2], [b / 2, (i + 0.5) * q], [S - b / 2, (i + 0.5) * q]]) { g.beginPath(); g.moveTo(x, y - q * 0.3); g.lineTo(x + q * 0.3, y); g.lineTo(x, y + q * 0.3); g.lineTo(x - q * 0.3, y); g.fill(); } g.restore(); },
};
const sheet = S => { const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); g.lineCap = g.lineJoin = 'round'; return [c, g]; };

// Flaches Bild ohne Webspuren, auch für die Knöpfe im Menü
export function drawCloth(s, S = 512, aspect = 1) {
  const [c, g] = sheet(S), [m, h] = sheet(S); g.fillStyle = pick(s, 'tuchB'); g.fillRect(0, 0, S, S); h.fillStyle = pick(s, 'tuchA'); MUSTER[pick(s, 'muster')](h, S); g.drawImage(m, 0, 0);
  const e = pick(s, 'zeichen'); if (!e) return c; const w = S * 0.68 / Math.max(1, aspect), q = S * 0.68 * Math.min(1, aspect), x = (S - w) / 2, y = (S - q) / 2 - S * 0.02;
  if (!['uni', 'borte'].includes(pick(s, 'muster'))) { const o = drawEmblem(e, light(pick(s, 'farbe')) ? '#2b241f' : '#efe8d6', S >> 1), d = S * 0.011; for (let i = 0; i < 12; i++) g.drawImage(o, x + Math.cos(i * TAU / 12) * d, y + Math.sin(i * TAU / 12) * d, w, q); } // aufgenähter Saum hält das Zeichen auf bunten Mustern lesbar
  g.drawImage(drawEmblem(e, pick(s, 'farbe'), S >> 1), x, y, w, q); return c;
}
export function drawEmblem(name, color, S = 128) { const [c, g] = sheet(S); g.scale(S / 100, S / 100); g.fillStyle = g.strokeStyle = color; EMBLEMS[name](g); return c; }

export function sailTexture(s, aspect = 1) {
  const S = 512, c = drawCloth(s, S, aspect), g = c.getContext('2d'), im = g.getImageData(0, 0, S, S), px = im.data, r = rng(3), n = Float32Array.from({ length: 1024 }, () => r());
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const u = i / S, v = 1 - j / S, st = u * 7, f = st - Math.floor(st), a = i >> 1, b = j >> 1; let m = 1 - 0.05 * n[(a * 7 + b * 3) % 1024] - 0.05 * n[((a >> 3) + (b >> 4) * 32) % 1024] - 0.1 * n[((a >> 5) + (b >> 5) * 8) % 1024];
    if (f < 0.045 || f > 0.955) m *= 0.8; if (u < 0.018 || u > 0.982 || v < 0.02 || v > 0.98) m *= 0.68; // Nähte und Liektau
    for (const rv of [0.36, 0.38]) if (Math.abs(v - rv) < 0.006) m *= 0.8; if (Math.abs(v - 0.37) < 0.012 && (st * 2) % 1 > 0.42 && (st * 2) % 1 < 0.58) m *= 0.45; // Reffband
    m *= 0.86 + 0.14 * Math.min(1, v * 4); const k = (j * S + i) * 4; px[k] *= m; px[k + 1] *= m; px[k + 2] *= m;
  }
  g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
