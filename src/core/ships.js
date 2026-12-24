// Schiffstypen: Werte in data/ships.json, dort steht nur, was von der Jolle (boat.json) abweicht. Reihenfolge = Nummer im Koop und im Spielstand.
import base from '../data/boat.json'; import list from '../data/ships.json';
const merge = (a, b) => { const o = { ...a }; for (const k in b) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? merge(a[k] || {}, b[k]) : b[k]; return o; };
export const SHIPS = list.map((s, nr) => ({ ...merge(base, s), nr }));
export const shipOf = k => SHIPS[k] || SHIPS.find(s => s.id === k) || SHIPS[0];

// Rumpfform für Bild, Wasser-Ausschnitt und Gestaltung. t = -1 Bug … 1 Heck, s = 0 Kiel … 1 Bordkante, side ±1, off = Abstand nach außen
export function hullOf(ship) {
  const { hl, hb, full: [p, q], sheer, rise: [r0, r1], keel } = ship.hull, kr = -keel * 1.55;
  const beamAt = t => hb * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), p)), q), sheerAt = t => sheer + (t < 0 ? r0 : r1) * Math.pow(Math.abs(t), 3), keelAt = t => keel + kr * Math.pow(Math.abs(t), 6);
  // halbe Innenbreite auf Höhe y
  const widthAt = (t, y) => { const v = Math.min(1, Math.max(0, (y - keelAt(t)) / (sheerAt(t) - keelAt(t)))); return beamAt(t) * Math.pow(Math.sqrt(1 - (1 - v) ** 2), 0.85); };
  const point = (t, s, side, off = 0) => { const a = s * Math.PI / 2, yk = keelAt(t), ys = sheerAt(t), x = beamAt(t) * Math.pow(Math.sin(a), 0.85), y = yk + (ys - yk) * (1 - Math.cos(a)); return [side * (x + off * Math.max(0.35, Math.sin(a))), y - off * Math.cos(a), t * hl]; };
  return { hl, hb, full: [p, q], beamAt, sheerAt, keelAt, widthAt, point };
}
