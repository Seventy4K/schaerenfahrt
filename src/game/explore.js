// Aufdeckbare Karte: Raster aus Feldern zu 12 m. Höhe über dem Meer erweitert die Sicht, Aussichtspunkte lohnen sich also.
import { clamp, hash2 } from '../core/noise.js';
import data from '../data/explore.json';
const PX = 640; let G = 168, C = 12, O = 1008; // Felder je Seite, Feldgröße, halbe Weltgröße
const make = (w) => { const c = document.createElement('canvas'); c.width = c.height = w; return c; };
export class Explore {
  constructor(world, saved) {
    O = world.half; G = Math.round(2 * O / C); this.world = world; this.a = new Uint8Array(G * G); this.all = false; this.t = 0; this.dirty = true; this.land = 0; this.isLand = new Uint8Array(G * G);
    for (let k = 0; k < G * G; k++) if (Math.hypot(...this.mid(k)) < (world.core ?? 1e9) && world.heightAt(...this.mid(k)) > 0) { this.isLand[k] = 1; this.land++; }
    if (saved) try { const s = atob(saved); if (s.length === G * G / 8) for (let k = 0; k < G * G; k++) if (s.charCodeAt(k >> 3) & (1 << (k & 7))) this.a[k] = 255; } catch {}
    this.count();
  }
  mid(k) { return [(k % G + 0.5) * C - O, ((k / G | 0) + 0.5) * C - O]; }
  forget(swept) { let ch = false; for (let k = 0; k < G * G; k++) if (this.a[k] && swept(...this.mid(k))) { this.a[k] = 0; ch = true; } if (ch) this.dirty = true; } // der Wandelsturm macht den Ring wieder unbekannt
  save() { const b = new Uint8Array(G * G / 8); for (let k = 0; k < G * G; k++) if (this.a[k]) b[k >> 3] |= 1 << (k & 7); return btoa(String.fromCharCode(...b)); }
  count() { let n = 0; for (let k = 0; k < G * G; k++) if (this.a[k] && this.isLand[k]) n++; this.share = this.land ? n / this.land : 0; }
  reveal(x, z, r) {
    const ci = (x + O) / C - 0.5, cj = (z + O) / C - 0.5, q = r / C; let ch = false;
    for (let j = Math.max(0, Math.ceil(cj - q)); j <= Math.min(G - 1, cj + q); j++) for (let i = Math.max(0, Math.ceil(ci - q)); i <= Math.min(G - 1, ci + q); i++) { const k = j * G + i; if (!this.a[k] && Math.hypot(i - ci, j - cj) <= q) { this.a[k] = 255; ch = true; } }
    if (ch) { this.dirty = true; this.count(); }
  }
  update(dt, x, y, z, boat) { if ((this.t -= dt) > 0) return; this.t = 0.25; this.reveal(x, z, boat ? data.boat : Math.min(data.max, data.foot + Math.max(0, y) * data.perMeterHeight)); }
  knows(x, z) { const i = clamp((x + O) / C | 0, 0, G - 1), j = clamp((z + O) / C | 0, 0, G - 1); return this.all || this.a[j * G + i] > 0; }
  canvas() { // Pergament über allem Unbekannten, null = alles sichtbar
    if (this.all) return null; if (!this.dirty) return this.cv; this.dirty = false;
    const m = make(G), mg = m.getContext('2d'), im = mg.createImageData(G, G); for (let k = 0; k < G * G; k++) im.data[k * 4 + 3] = this.a[k]; mg.putImageData(im, 0, 0);
    if (!this.paper) { // einmalig: Papier mit Flecken und feinen Wellenstrichen
      const p = this.paper = make(PX), g = p.getContext('2d'); g.fillStyle = '#d9c79b'; g.fillRect(0, 0, PX, PX);
      for (let i = 0; i < 70; i++) { const x = hash2(3, i, 0) * PX, y = hash2(3, i, 1) * PX, r = 30 + hash2(3, i, 2) * 90, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, i & 1 ? 'rgba(120,85,45,.10)' : 'rgba(255,245,210,.14)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
      g.strokeStyle = 'rgba(90,62,34,.22)'; g.lineWidth = 1.2; for (let i = 0; i < 230; i++) { const x = hash2(5, i, 0) * PX, y = hash2(5, i, 1) * PX; g.beginPath(); g.moveTo(x - 9, y); g.quadraticCurveTo(x - 4.5, y - 5, x, y); g.quadraticCurveTo(x + 4.5, y + 5, x + 9, y); g.stroke(); }
    }
    const c = this.cv ||= make(PX), g = c.getContext('2d'); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, PX, PX); g.drawImage(this.paper, 0, 0);
    g.globalCompositeOperation = 'destination-out'; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.filter = 'blur(3px)'; g.drawImage(m, 0, 0, PX, PX); g.filter = 'none'; g.drawImage(m, 0, 0, PX, PX);
    return c;
  }
}
