// Plätze für das fertige Haus: Bauprüfung für jeden Ort und Suche nach Ruinen (Aussicht) und Buchten (Schutz). Reine Logik, ohne Grafik.
import { hashString, rng, clamp } from './noise.js';
import data from '../data/home.json';
const D = data;

// Lokale Koordinaten des Hauses <-> Welt (Heading wie in three: Front = -z)
export const toWorld = (p, lx, lz) => { const c = Math.cos(p.heading), s = Math.sin(p.heading); return [p.x + lx * c + lz * s, p.z - lx * s + lz * c]; };
export const toLocal = (p, x, z) => { const c = Math.cos(p.heading), s = Math.sin(p.heading), dx = x - p.x, dz = z - p.z; return [dx * c - dz * s, dx * s + dz * c]; };

/** Passt das Haus hierhin? -> { ok, reason, floor (Bodenhöhe des Hauses), low, uneven, boggy (nur ein Moortümpel stört) } */
export function checkSpot(world, pose) {
  let lo = 1e9, hi = -1e9, river = 0;
  const front = -(D.halfDepth + D.porch);
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 5; j++) {
    const [x, z] = toWorld(pose, (i / 2 - 1) * D.halfWidth, front + (D.halfDepth - front) * j / 5), h = world.heightAt(x, z);
    if (h < lo) lo = h; if (h > hi) hi = h; river = Math.max(river, world.riverAt(x, z));
  }
  const [sx, sz] = toWorld(pose, 0, front - D.steps), sh = world.heightAt(sx, sz); hi = Math.max(hi, sh);
  const r = { ok: false, reason: '', floor: hi + D.plinth, low: Math.min(lo, sh), uneven: hi - Math.min(lo, sh) }, no = t => { r.reason = t; return r; };
  if (Math.hypot(pose.x, pose.z) > (world.core ?? 1e9) - 8) return no('Hier wandelt der Sturm das Land. Bau weiter innen');
  if (Math.min(lo, sh) < D.minHeight) return no('Zu nah am Wasser');
  if (river > 0.8) return no('Hier fließt ein Fluss');
  if (r.uneven > D.maxUneven) return no('Zu steil');
  const p = world.pier, l = Math.hypot(p.x1 - p.x0, p.z1 - p.z0), u = clamp(((pose.x - p.x0) * (p.x1 - p.x0) + (pose.z - p.z0) * (p.z1 - p.z0)) / (l * l), 0, 1);
  if (Math.hypot(pose.x - p.x0 - (p.x1 - p.x0) * u, pose.z - p.z0 - (p.z1 - p.z0) * u) < 7) return no('Der Steg muss frei bleiben');
  for (const q of world.runes) if (Math.hypot(q.x - pose.x, q.z - pose.z) < 8) return no('Zu nah am Runenstein');
  if (world.arena && Math.hypot(world.arena.x - pose.x, world.arena.z - pose.z) < 26) return no('Hier ruht der Ankertote. Such dir einen anderen Platz');
  if (world.pools?.some(q => Math.hypot(q.x - pose.x, q.z - pose.z) < q.r + D.halfWidth + 1)) { r.boggy = true; return no('Hier ist das Moor zu nass'); }
  r.ok = true; return r;
}

// Alles, was man vom Startmeer aus per Boot und zu Fuß erreicht
export function reachable(world) {
  const { N, H, cell, half } = world, id = (x, z) => clamp(Math.round((z + half) / cell), 0, N - 1) * N + clamp(Math.round((x + half) / cell), 0, N - 1);
  const sail = new Uint8Array(N * N), reach = new Uint8Array(N * N), st = [id(world.boatSpot.x, world.boatSpot.z)]; sail[st[0]] = 1;
  const kern = k => Math.hypot(-half + (k % N) * cell, -half + ((k / N) | 0) * cell) < (world.core ?? 1e9) - 8; // nur festes Land, sonst hingen die Plätze vom Sturmstand ab
  const each = (c, f) => { const x = c % N, y = (c / N) | 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if ((a || b) && x + a >= 0 && y + b >= 0 && x + a < N && y + b < N) f(c + b * N + a, a && b ? 1.4 : 1); };
  while (st.length) each(st.pop(), k => { if (!sail[k] && H[k] < -1.6 && kern(k)) { sail[k] = 1; st.push(k); } });
  for (let k = 0; k < N * N; k++) if (sail[k]) { reach[k] = 1; st.push(k); }
  while (st.length) { const c = st.pop(); each(c, (k, w) => { if (!reach[k] && kern(k) && Math.abs(H[k] - H[c]) <= 2.1 * w) { reach[k] = 1; st.push(k); } }); }
  return { sail, reach, id };
}

/** Findet die besonderen Plätze: [{ type:'ruine'|'bucht', x, z, y, heading, name, boat? }], deterministisch je Welt. blocked(x, z, d) meldet Riffe und Wracks */
export function findHomeSites(world, blocked = () => false) {
  const { N, H, cell, half, start } = world, { sail, reach, id } = reachable(world), S = D.sites, cand = { ruine: [], bucht: [] }, TAU = Math.PI * 2;
  const seaAt = (x, z) => sail[id(x, z)] && Math.hypot(x, z) < (world.core ?? half * 0.95) - 8;
  for (let j = 8; j < N - 8; j += 2) for (let i = 8; i < N - 8; i += 2) {
    const c = j * N + i, h = H[c]; if (!reach[c] || h < 1.6 || h > 60) continue;
    const x = -half + i * cell, z = -half + j * cell; if (Math.hypot(x, z) > (world.core ?? 1e9) - 30) continue;
    if (Math.abs(H[c + 2] - H[c - 2]) > 2.6 || Math.abs(H[c + 2 * N] - H[c - 2 * N]) > 2.6 || world.river[c] > 0.5) continue; // grob eben
    if (Math.hypot(x - start.x, z - start.z) < S.startDistance || world.runes.some(r => Math.hypot(r.x - x, r.z - z) < S.runeDistance) || world.enemySpawns.some(e => Math.hypot(e.x - x, e.z - z) < S.foeDistance)) continue;
    if (h > 9) { // Ruine: hoch über dem Meer, Front zur weitesten Aussicht
      let best = -1, dir = 0, total = 0; const v = [];
      for (let a = 0; a < 16; a++) { const dx = Math.cos(a / 16 * TAU), dz = Math.sin(a / 16 * TAU); let ang = -9, s = 0; for (const d of [12, 25, 45, 80, 130, 200, 300]) { const y = Math.max(0, world.heightAt(x + dx * d, z + dz * d)), g = (y - h - 4) / d; if (g >= ang) { ang = g; s += y <= 0 ? 1.6 : 1; } } v.push(s); total += s; }
      for (let a = 0; a < 16; a++) { const s = v[a] * 2 + v[(a + 1) % 16] + v[(a + 15) % 16]; if (s > best) { best = s; dir = a / 16 * TAU; } }
      cand.ruine.push({ type: 'ruine', x, z, heading: Math.atan2(-Math.cos(dir), -Math.sin(dir)), v: best / 4 + total / 16 + Math.min(h, 40) / 5 - world.forestAt(x, z) * 2.5 });
    } else if (h < 7) { // Bucht: Wasser vor der Tür, ringsum Land, aber eine offene Ausfahrt
      let near = 1e9, dir = 0; for (let a = 0; a < 16; a++) for (let d = 9; d <= 33; d += 3) if (seaAt(x + Math.cos(a / 16 * TAU) * d, z + Math.sin(a / 16 * TAU) * d)) { if (d < near) { near = d; dir = a / 16 * TAU; } break; }
      if (near > 33) continue;
      const wx = x + Math.cos(dir) * (near + 9), wz = z + Math.sin(dir) * (near + 9); if (!seaAt(wx, wz)) continue; let shut = 0;
      for (let a = 0; a < 24; a++) for (let d = 9; d <= 150; d += 6) if (world.heightAt(wx + Math.cos(a / 24 * TAU) * d, wz + Math.sin(a / 24 * TAU) * d) > 0) { shut += 1 - d / 400; break; }
      if (shut < 11) continue;
      cand.bucht.push({ type: 'bucht', x, z, heading: Math.atan2(-Math.cos(dir), -Math.sin(dir)), v: shut / 3 - near / 12, wx, wz });
    }
  }
  const out = [], r = rng(hashString(world.seed + '/plaetze'));
  for (const type of ['bucht', 'ruine']) {
    const names = D.names[type].slice(); cand[type].sort((a, b) => b.v - a.v);
    for (let need = S.minDistance, n = 0; n < S[type] && need > 60; need *= 0.7) for (const q of cand[type]) {
      if (n >= S[type]) break; if (out.some(o => Math.hypot(o.x - q.x, o.z - q.z) < (o.type === type ? need * 1.6 : need))) continue;
      const k = checkSpot(world, q); if (!k.ok || k.uneven > 1.5) continue;
      const s = { type, x: q.x, z: q.z, y: k.floor, heading: q.heading, name: names.splice((r() * names.length) | 0, 1)[0] };
      if (type === 'bucht') { const b = berth(world, seaAt, q, blocked); if (!b) continue; s.boat = b; }
      out.push(s); n++;
    }
  }
  return out;
}
// Liegeplatz: nächstes Wasser, in dem das ganze Boot schwimmt; Bug zur Ausfahrt
function berth(world, seaAt, q, blocked) {
  for (let r = 0; r < 26; r += 2) for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2, x = q.x + (q.wx - q.x) * 0.75 + Math.cos(a) * r, z = q.z + (q.wz - q.z) * 0.75 + Math.sin(a) * r; let ok = seaAt(x, z) && !blocked(x, z, 9);
    for (let k = 0; ok && k < 8; k++) ok = world.heightAt(x + Math.cos(k * 0.785) * 4, z + Math.sin(k * 0.785) * 4) < -1.4;
    if (ok) return { x, z, heading: q.heading };
  }
  return null;
}
