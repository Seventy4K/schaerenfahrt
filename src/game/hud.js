import { polarTest, waterLoss } from '../core/boat.js';
const D = Math.PI / 180, $ = id => document.getElementById(id);
const STAGE = { '-1': 'Rückwärts rudern', 0: 'Treiben', 1: 'Rudern', 2: 'Halbes Segel', 3: 'Volles Segel' };
const LAGE = { flaute: 'Ruhig', heiter: 'Heiter', klar: 'Klar', brise: 'Brise', regen: 'Regen', sturm: 'Sturm', unwetter: 'Unwetter' };
let shown = 0;
export const kn = v => (v * 1.944).toFixed(1).replace('.', ',');
export const windName = dir => ['West', 'Nordwest', 'Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest'][((Math.round(dir / (Math.PI / 4)) % 8) + 8) % 8]; // weht nach dir, kommt aus der Gegenrichtung

export function drawCompass(ctx, runes, mates = []) {
  const c = $('compass'), g = c.getContext('2d'), W = c.width, H = c.height, yaw = camYaw(ctx), p = ctx.player.pos, f = W / (150 * D);
  g.clearRect(0, 0, W, H); g.textAlign = 'center'; g.lineWidth = 3; g.shadowColor = '#000b'; g.shadowBlur = 6;
  const at = a => { const d = Math.atan2(Math.sin(a - yaw), Math.cos(a - yaw)); return Math.abs(d) < 75 * D ? W / 2 + d * f : null; }, fade = x => Math.min(1, Math.min(x, W - x) / 110);
  for (let i = 0; i < 24; i++) { const x = at(i * 15 * D); if (x == null) continue; g.globalAlpha = fade(x); const n = { 0: 'N', 6: 'O', 12: 'S', 18: 'W' }[i]; g.fillStyle = g.strokeStyle = '#f3ead6'; if (n) { g.font = '600 34px Constantia, Georgia, serif'; g.fillText(n, x, 34); } else { g.beginPath(); g.moveTo(x, 14); g.lineTo(x, i % 3 ? 24 : 32); g.stroke(); } }
  let lab = []; for (const r of [...runes].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))) { const dx = r.x - p.x, dz = r.z - p.z, x = at(Math.atan2(dx, -dz)); if (x == null) continue; g.globalAlpha = fade(x) * (r.active ? 0.45 : 1); g.fillStyle = r.active ? '#e6b45a' : '#7fe0dc'; g.beginPath(); g.moveTo(x, 40); g.lineTo(x + 9, 52); g.lineTo(x, 64); g.lineTo(x - 9, 52); g.fill(); g.font = '22px "Segoe UI", sans-serif'; if (!r.active && !lab.some(l => Math.abs(l - x) < 90)) lab.push(x), g.fillText(Math.round(Math.hypot(dx, dz)) + ' m', x, 85); }
  for (const m of mates) if (m.fig && m.dist > 12) { const P = m.fig.pos, x = at(Math.atan2(P.x - p.x, -(P.z - p.z))); if (x == null) continue; g.globalAlpha = fade(x); g.fillStyle = m.look.farbe; g.beginPath(); g.arc(x, 52, 9, 0, 7); g.fill(); g.font = '600 20px "Segoe UI", sans-serif'; g.fillText(m.name, x, 85); }
  for (const w of ctx.seaMonsters?.giants || []) { const x = at(Math.atan2(w.x - p.x, -(w.z - p.z))); if (x == null || Math.hypot(w.x - p.x, w.z - p.z) > 260) continue; g.globalAlpha = fade(x) * w.fade; g.strokeStyle = '#9fd8ff'; g.lineWidth = 4; g.beginPath(); for (let i = 0; i <= 24; i++) g.lineTo(x - 15 + i * 1.25, 54 - Math.sin(i / 24 * 9.42) * 7); g.stroke(); } // Tierwelle
  if (ctx.wandel) { const s = ctx.wandel.pos, x = at(Math.atan2(s.x - p.x, -(s.z - p.z))); if (x != null) { g.globalAlpha = fade(x); g.strokeStyle = ctx.wandel.dist < 420 ? '#ff9a80' : '#c3c8d6'; g.lineWidth = 3.5; g.beginPath(); for (let i = 0; i < 26; i++) { const q = i / 25, a = q * 10; g.lineTo(x + Math.cos(a) * q * 13, 52 + Math.sin(a) * q * 12); } g.stroke(); } } // Wandelsturm
  g.globalAlpha = 1;
}
const camYaw = ctx => { const e = ctx.camera.matrixWorld.elements; return Math.atan2(-e[8], e[10]); };

const setting = (b, name) => { const d = Math.abs(b.stage - b.hoist); return d < 0.01 ? name : `${b.stage ? name : 'Segel geborgen'} in ${Math.ceil(d * b.d.sail.stageTime)} s`; }; // Segel wird gerade gesetzt oder geborgen
export function drawSail(ctx, gear) { // Boot von oben, Bug zeigt nach oben
  const b = ctx.boat, t = b.tel, g = $('rose').getContext('2d'), R = 180; g.clearRect(0, 0, 360, 360); g.save(); g.translate(R, R);
  g.fillStyle = '#0b1a1fa8'; g.beginPath(); g.arc(0, 0, 172, 0, 7); g.fill();
  const wa = t.twa * D; g.save(); g.rotate(-wa); // Richtung, aus der der wahre Wind kommt
  g.fillStyle = '#b8392b66'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 172, -Math.PI / 2 - 40 * D, -Math.PI / 2 + 40 * D); g.fill();
  g.strokeStyle = g.fillStyle = '#7fe0dc'; g.lineWidth = 7; g.beginPath(); g.moveTo(0, -164); g.lineTo(0, -112); g.stroke(); g.beginPath(); g.moveTo(-15, -118); g.lineTo(15, -118); g.lineTo(0, -92); g.fill(); g.restore();
  g.save(); g.rotate(-t.awa * D); g.strokeStyle = '#f3ead6'; g.lineWidth = 3; g.setLineDash([8, 7]); g.beginPath(); g.moveTo(0, -164); g.lineTo(0, -92); g.stroke(); g.restore();
  g.strokeStyle = '#f3ead6'; g.lineWidth = 4; g.fillStyle = '#6d3f22'; g.beginPath(); g.moveTo(0, -84); g.bezierCurveTo(34, -40, 34, 40, 14, 80); g.lineTo(-14, 80); g.bezierCurveTo(-34, 40, -34, -40, 0, -84); g.fill(); g.stroke();
  g.save(); g.translate(0, 80); g.rotate(-b.rudder); g.lineWidth = 7; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 28); g.stroke(); g.restore();
  g.save(); g.translate(0, -18);
  if (b.stage && !b.autoTrim) { g.save(); g.rotate(-Math.sign(t.awa || 1) * t.best * D); const zug = ctx.shanty.takt.zug, F = 5 * D; g.fillStyle = `rgba(255,${200 + 27 * zug | 0},${90 + 64 * zug | 0},${0.3 + 0.55 * zug})`; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 116 + 8 * zug, Math.PI / 2 - F, Math.PI / 2 + F); g.fill(); g.restore(); }
  g.rotate(-b.boom); g.strokeStyle = b.hoist ? (t.luff ? '#e0705f' : '#fff') : '#8a8a80'; g.lineWidth = 4 + 2.5 * b.hoist; const rah = b.d.sail.square, y0 = rah ? -58 : 0, y1 = rah ? 58 : 104; g.beginPath(); g.moveTo(0, y0); g.quadraticCurveTo(t.luff ? 0 : Math.sign(b.boom) * 8 * b.hoist, (y0 + y1) / 2, 0, y1); g.stroke(); g.restore(); g.restore();
  const trim = b.autoTrim ? 'Schot: Auto-Trimm' : `Schot ${Math.round(b.sheet)}°${b.stage ? (ctx.shanty.boee ? ', <b class="zug">Böe erwischt!</b>' : ctx.shanty.takt.zug > 0.95 ? ', <b class="zug">im Zug</b>' : Math.abs(b.sheet - t.best) < 5 ? ', gut getrimmt' : b.sheet > t.best ? ', dichter holen (Shift+Q)' : ', auslassen (Shift+E)') : ''}`;
  const h = b.heading(), v = Math.abs(b.vel[0] * Math.sin(h) + b.vel[2] * Math.cos(h)); shown = Math.abs(v - shown) > 4 ? v : shown + (v - shown) * 0.15; // Fahrt über Grund, damit Schub und Bremsen durch Wellen ablesbar sind
  $('sailTxt').innerHTML = `<b>${kn(shown)} kn</b><br>${b.sunk ? 'Geht unter' : b.capsized ? 'Gekentert' : setting(b, STAGE[gear])}<br>${ctx.vorrat.line}${trim}<br>${b.full >= 0.01 ? `<span style="color:${b.full > 0.5 ? '#ff8a76' : '#7fe0dc'}">Wasser ${Math.floor(b.full * 100)} %${ctx.input?.touch ? ' (−' : ', Tempo −'}${Math.round(waterLoss(b.full, b.d.flood.loss) * 100)} %${ctx.input?.touch ? ')' : ''}</span><br>` : ''}${LAGE[ctx.wind.kind] || ''}, Wind ${kn(t.tw)} kn${b.capsized ? '' : b.risk > 0.3 && Math.abs(t.heel) > 30 ? '<br><span style="color:#ff8a76">Kurve kippt das Boot!</span>' : Math.abs(t.heel) > 52 ? '<br><span style="color:#ff8a76">Kentergefahr!</span>' : ''}${gear > 1 && Math.abs(t.twa) < 38 ? '<br>Zu nah am Wind, abfallen' : ''}`;
}
export function telemetry(ctx) {
  const t = ctx.boat.tel, w = ctx.wind, f = (v, n = 1) => v.toFixed(n).padStart(6), i = ctx.renderer.info.render;
  $('tele').textContent = `Fahrt           ${f(t.speed)} m/s\nWahrer Wind     ${f(t.tw)} m/s  ${f(Math.abs(t.twa), 0)}°\nScheinb. Wind   ${f(t.aw)} m/s  ${f(Math.abs(t.awa), 0)}°\nAnstellwinkel   ${f(t.alpha, 0)}°\nAbdrift         ${f(t.leeway)}°\nKrängung        ${f(t.heel, 0)}°\nVortrieb        ${f(t.drive, 0)} N\nSeitenkraft     ${f(t.side, 0)} N\nWellenhöhe      ${f(w.sea)} m\nWind aus        ${windName(w.dir)}\nWasser im Boot  ${f(ctx.boat.water, 0)} kg\nBildrate        ${f(ctx.fps || 0, 0)}  ${ctx.quality}\nDreiecke        ${f(ctx.tris / 1000 || 0, 0)} Tsd., ${ctx.calls || 0} Aufrufe`;
}
export function drawPolar(cv, ship = 0) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height, cx = 60, cy = H * 0.42, all = [['#7fe0dc', polarTest(7, { seconds: 40, ship })], ['#e6b45a', polarTest(7, { seconds: 40, auto: true, ship })]], k = (H * 0.38) / Math.max(12, ...all[0][1].map(p => p.speed)); g.clearRect(0, 0, W, H); g.font = '20px "Segoe UI",sans-serif'; g.fillStyle = '#f3ead6'; g.strokeStyle = '#47656b'; g.lineWidth = 1.5;
  for (const v of [4, 8, 12]) { g.beginPath(); g.arc(cx, cy, v * k, -Math.PI / 2, Math.PI / 2); g.stroke(); g.fillText(v + ' m/s', cx + 4, cy - v * k - 4); }
  for (const a of [45, 90, 135]) { g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.sin(a * D) * 12.8 * k, cy - Math.cos(a * D) * 12.8 * k); g.stroke(); g.fillText(a + '°', cx + Math.sin(a * D) * 13.2 * k, cy - Math.cos(a * D) * 13.2 * k + 6); }
  for (const [col, r] of all) { g.strokeStyle = col; g.lineWidth = 4; g.beginPath(); r.forEach((p, i) => { const v = Math.max(0, p.speed), x = cx + Math.sin(p.deg * D) * v * k, y = cy - Math.cos(p.deg * D) * v * k; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); }
  g.fillStyle = '#7fe0dc'; g.fillText('bester Handtrimm', cx, H - 34); g.fillStyle = '#e6b45a'; g.fillText('Auto-Trimm', cx + 200, H - 34); g.fillStyle = '#f3ead6'; g.fillText('Wind von oben, 7 m/s', cx, H - 8);
}
