// Fehler melden (nur im Dev-Modus): Bild vom Spiel, mit dem Finger markieren, kurze Nachricht, dazu Seed, Ort, Version und Gerät.
// Alles zusammen geht als ein Bild ins Teilen-Menü des Geräts, ohne Teilen-Menü als Datei herunter. Das Spiel selbst sendet nichts.
import M from '../data/melden.json'; import { BUILD } from './version.js';
const $ = id => document.getElementById(id), errors = [], two = v => String(v).padStart(2, '0');
const keep = s => { errors.push(`${new Date().toLocaleTimeString('de')} ${String(s).slice(0, 400)}`); if (errors.length > 8) errors.shift(); };
addEventListener('error', e => keep(e.error?.stack || e.message)); addEventListener('unhandledrejection', e => keep(e.reason?.stack || e.reason));

export class Melden {
  constructor({ ctx, dev, still, resume }) {
    Object.assign(this, { ctx, dev, still, resume }); const el = this.el = document.createElement('section'); el.id = 'meld'; el.hidden = true;
    el.innerHTML = `<div id="meldBox"><div id="meldLinks"><canvas id="meldBild"></canvas><div class="btns"><button id="meldLeer">Markierung löschen</button><button id="meldWahl">Anderes Bild</button><input id="meldDatei" type="file" accept="image/*" hidden></div></div>
<form id="meldForm" autocomplete="off"><h2>Fehler melden</h2><textarea id="meldText" rows="4" maxlength="4000" placeholder="Was stimmt nicht?" aria-label="Nachricht"></textarea>
<div class="btns"><button id="meldTeilen" class="main">Teilen</button><button type="button" id="meldZu">Abbrechen</button></div><p id="meldInfo" role="status"></p></form></div>`;
    document.body.append(el); const b = document.createElement('button'); b.id = 'pmeld'; b.textContent = 'Fehler melden'; b.onclick = () => this.open(); document.querySelector('#panel header').after(b);
    for (const n of ['keydown', 'keyup', 'contextmenu', 'wheel']) el.addEventListener(n, e => { e.stopPropagation(); if (n === 'keydown' && e.key === 'Escape') this.close(); }); // Tippen steuert nicht das Spiel
    const v = this.view = $('meldBild'); let from = null;
    const at = e => { const r = v.getBoundingClientRect(); return [(e.clientX - r.left) * v.width / r.width, (e.clientY - r.top) * v.height / r.height]; };
    const line = e => { const g = v.getContext('2d'), p = at(e); g.strokeStyle = '#ff3b2f'; g.lineWidth = Math.max(4, v.width * M.strich); g.lineCap = 'round'; g.beginPath(); g.moveTo(...from); g.lineTo(...p); g.stroke(); from = p; };
    v.onpointerdown = e => { v.setPointerCapture(e.pointerId); from = at(e); line(e); }; v.onpointermove = e => { if (from) line(e); }; v.onpointerup = v.onpointercancel = () => { from = null; };
    $('meldLeer').onclick = () => this.show(); $('meldWahl').onclick = () => $('meldDatei').click(); $('meldDatei').onchange = e => { this.load(e.target.files[0]); e.target.value = ''; };
    el.addEventListener('paste', e => { const f = [...e.clipboardData?.files || []].find(f => f.type.startsWith('image/')); if (f) { e.preventDefault(); this.load(f); } });
    $('meldForm').onsubmit = e => { e.preventDefault(); this.share(); }; $('meldZu').onclick = () => this.close();
  }
  state(text = '') { $('meldInfo').textContent = text; }
  open() {
    if (!this.el.hidden || !this.ctx()) return; const shot = this.still(); this.facts = this.collect(); this.set(shot, shot.width, shot.height); this.el.hidden = false; document.exitPointerLock?.(); this.state();
  }
  close() { if (this.el.hidden) return; document.activeElement?.blur?.(); this.el.hidden = true; this.resume(); }
  set(src, w, h) { const k = Math.min(1, M.breite / Math.max(w, h)), c = this.base = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); this.show(); }
  show() { const v = this.view; v.width = this.base.width; v.height = this.base.height; v.getContext('2d').drawImage(this.base, 0, 0); }
  async load(file) { if (!file) return; try { const b = await createImageBitmap(file); this.set(b, b.width, b.height); b.close(); } catch { this.state('Dieses Bild lässt sich nicht öffnen.'); } }
  collect() { // alles, womit sich die Stelle wiederfinden lässt
    const c = this.ctx(), p = c.player, r = n => +(+n || 0).toFixed(2), gl = c.renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'), n = navigator; let lines = []; try { lines = this.dev.lines.call({ ctx: this.ctx, cpu: this.dev.cpu, s: { leistung: true, welt: true } }); } catch {}
    return { zeit: new Date().toISOString(), version: BUILD, seed: c.world.seed, ort: [r(p.pos.x), r(p.pos.y), r(p.pos.z)], blick: [r(p.yaw), r(p.pitch)], zustand: p.mode, hoehle: c.cave.on ? { name: c.cave.name ?? `Höhle ${c.seaMonsters.lairs.indexOf(c.cave.lair) + 1}`, seed: c.cave.seed.replaceAll('\n', ' / '), raum: c.cave.halle?.in ? 'große Halle' : 'Schacht', stand: c.cave.state } : null, tageszeit: r(c.day), wetter: c.wind.kind, bildrate: Math.round(c.fps || 0), grafik: c.quality,
      geraet: { browser: n.userAgent, finger: n.maxTouchPoints, fenster: [innerWidth, innerHeight], punktdichte: devicePixelRatio, grafikkarte: x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : '' }, anzeige: lines, fehler: [...errors] };
  }
  blob(c = this.view) { return new Promise(ok => c.toBlob(ok, 'image/jpeg', M.guete)); }
  get text() { return $('meldText').value.trim(); }
  async share() { // Text und Angaben stehen mit im Bild, weil manche Apps beim Teilen nur das Bild übernehmen
    const v = this.view, f = this.facts, c = document.createElement('canvas'), g = c.getContext('2d'), W = c.width = Math.max(900, v.width), s = Math.round(W / 50), H = Math.round(v.height * W / v.width), rows = [], font = `${s}px system-ui,sans-serif`; g.font = font;
    for (const t of [...this.text.split('\n'), `Seed ${f.seed}, Ort ${f.ort.join(' / ')}, Blick ${f.blick.join(' / ')}, ${f.zustand}`, ...(f.hoehle ? [`${f.hoehle.name}, ${f.hoehle.raum}, ${f.hoehle.stand}, Höhlen-Seed ${f.hoehle.seed}`] : []), `Version ${f.version}, ${f.bildrate} FPS, ${f.grafik}, Fenster ${f.geraet.fenster.join(' × ')}, ${f.zeit}`, `Tageszeit ${f.tageszeit}, Wetter ${f.wetter}, ${f.geraet.grafikkarte}`, f.geraet.browser, ...f.fehler.slice(-2).map(e => e.split('\n')[0])]) {
      let row = ''; for (const w of t.split(' ')) { if (row && g.measureText(`${row} ${w}`).width > W - 2 * s) { rows.push(row); row = w; } else row = row ? `${row} ${w}` : w; } if (row) rows.push(row);
    }
    c.height = H + Math.round((rows.length * 1.4 + 1.2) * s); g.fillStyle = '#10262d'; g.fillRect(0, 0, W, c.height); g.drawImage(v, 0, 0, W, H); g.font = font; g.fillStyle = '#f3ead6'; g.textBaseline = 'top'; rows.forEach((t, i) => g.fillText(t, s, H + (0.7 + i * 1.4) * s));
    const d = new Date(f.zeit), name = `heimvind-fehler-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.jpg`, file = new File([await this.blob(c)], name, { type: 'image/jpeg' });
    if (navigator.canShare?.({ files: [file] })) try { await navigator.share({ files: [file], text: this.text || 'Fehler in Heimvind' }); $('meldText').value = ''; return this.close(); } catch (e) { if (e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); this.state('Als Bild gespeichert.');
  }
}
