// Nachrichtenformat und Glättung für den Koop. Reine Logik, läuft auch in node.
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789', PREFIX = 'koop-'; // ohne leicht verwechselbare Zeichen
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), n => LETTERS[n % LETTERS.length]).join('');
export const linkFor = (code, href) => `${href.split('#')[0]}#${PREFIX}${code}`;
export const readCode = text => { const s = String(text).trim().toLowerCase(), i = s.lastIndexOf(PREFIX); return (i < 0 ? s : s.slice(i + PREFIX.length)).replace(/[^a-z0-9]/g, '').slice(0, 12); }; // nimmt Code oder ganzen Link
export const codeFromHash = hash => hash.startsWith('#' + PREFIX) ? readCode(hash) : '';
export const cleanName = s => String(s ?? '').replace(/[\p{C}]/gu, '').trim().slice(0, 16) || 'Wanderer';

export const round = (v, k = 100) => Math.round(v * k) / k;
// Fremde Daten: nur endliche Zahlen in der erwarteten Menge durchlassen
export const nums = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite) ? a : null;
export const angleTo = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

// Stände mit Senderuhr; ausgegeben wird leicht verzögert, dafür ohne Ruckeln
export class Track {
  constructor(delay) { this.delay = delay; this.list = []; this.offset = null; }
  push(clock, data, now) {
    const off = now - clock; // kleinster beobachteter Versatz = schnellste Laufzeit; wächst langsam mit, falls die Uhren auseinanderlaufen
    if (this.offset === null || Math.abs(off - this.offset) > 2000) { this.offset = off; this.list.length = 0; } else this.offset = Math.min(off, this.offset + 0.2);
    const last = this.list[this.list.length - 1]; if (last && clock <= last.c) return; this.list.push({ c: clock, d: data }); if (this.list.length > 40) this.list.shift();
  }
  sample(now) { // -> [älter, neuer, 0..1]
    const L = this.list, t = now - this.offset - this.delay; if (!L.length) return null; while (L.length > 2 && L[1].c <= t) L.shift();
    if (L.length < 2) return [L[0].d, L[0].d, 1]; return [L[0].d, L[1].d, Math.min(1, Math.max(0, (t - L[0].c) / (L[1].c - L[0].c)))];
  }
}

// Gegner gehören immer genau einem Spieler. Bei Streit gewinnt der kleinere Name; der Gastgeber heißt wie der Raum und ist damit immer der kleinste.
export const wins = (a, b) => a < b;
