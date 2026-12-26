// Proviant an Bord: Kisten im Vorbeifahren aufnehmen, Leertaste zündet den Schub. Regeln core/proviant.js, Werte data/proviant.json.
import * as THREE from 'three';
import { proviant as P } from '../core/proviant.js';
const _v = new THREE.Vector3();

export class Vorrat {
  constructor(ctx, n) { this.ctx = ctx; this.n = Math.min(P.max, Math.max(0, n ?? P.start)); this.told = false; }
  // nimmt k Stück an Bord und liefert, wie viele Platz hatten
  add(k) { const n = Math.min(k, P.max - this.n); this.n += n; if (n) this.ctx.audio?.play?.('proviant'); return n; }
  use() {
    const c = this.ctx, b = c.boat, S = b.schub; if (b.capsized || !S.ready) return false;
    if (this.n < 1) { c.nein?.(); c.toast('Kein Proviant an Bord. Halte Ausschau nach Kisten mit rotem Wimpel.', 3); return false; }
    if (b.tel.grounded) { c.nein?.(); c.toast('Das Boot sitzt auf Grund. Erst freikommen, dann Proviant nutzen.', 3); return false; }
    S.start(b.d); this.n--; c.player.eatT = c.player.t; c.audio?.play?.('schub'); c.fx?.shake?.(0.22);
    const h = b.heading(), l = b.d.length / 2; for (const s of [-1, 1]) c.fx?.splash?.(_v.set(b.pos[0] + Math.sin(h) * l + Math.cos(h) * s * 0.6, b.pos[1] + 0.2, b.pos[2] + Math.cos(h) * l - Math.sin(h) * s * 0.6), 16, 1.2); return true;
  }
  // Kisten, die der Rumpf streift, kommen von selbst an Bord
  sweep() {
    const c = this.ctx, b = c.boat, L = c.seaLife; if (c.player.mode !== 'boot' || b.capsized || b.righting) return;
    const h = b.heading(), fx = -Math.sin(h), fz = -Math.cos(h), l = b.d.length / 2, w = b.d.beam / 2 + P.reach;
    for (const p of L.pieces) { const f = p.f; if (f.kind !== 'kiste' || f.gone > 0 || p.sink) continue; const x = f.x - b.pos[0], z = f.z - b.pos[2], u = Math.max(-l, Math.min(l, x * fx + z * fz)); if (Math.hypot(x - fx * u, z - fz * u) < w) L.take({ piece: p }); }
  }
  // Anzeige beim Segel
  get line() {
    const S = this.ctx.boat.schub; if (S.on) return `<b class="schub">Schub noch ${Math.ceil(S.left)} s</b><i class="schubB"><i style="width:${Math.min(100, S.left / P.time * 100).toFixed(1)}%"></i></i>${S.ready && this.n ? 'Leertaste: nachlegen<br>' : ''}`;
    if (this.ctx.input?.touch) return ''; // steht dort auf dem Knopf
    return this.n ? `Leertaste: Proviant (${this.n})<br>` : 'Kein Proviant<br>';
  }
}
