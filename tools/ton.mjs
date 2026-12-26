// Kommt Ton am Ausgang an? node tools/ton.mjs (nach dem Bauen). Misst den Pegel am Lautsprecher-Ausgang und spielt eine Unterbrechung wie am iPad nach.
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright'), exe = process.env.CHROME || '/usr/bin/google-chrome'; let fail = 0; const ok = (n, v, i = '') => { if (!v) fail++; console.log(v ? 'ok    ' : 'FALSCH', n, JSON.stringify(i)); };
const b = await chromium.launch({ ...(fs.existsSync(exe) ? { executablePath: exe } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const c = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true }), p = await c.newPage(); p.on('pageerror', e => { fail++; console.log('FEHLER', e.stack.slice(0, 500)); });
await p.addInitScript(() => {
  window.__hold = true; localStorage.setItem('schaerenfahrt-1', '{"quality":"niedrig"}'); const con = AudioNode.prototype.connect, taps = window.taps = [];
  AudioNode.prototype.connect = function (z, ...r) { if (z === this.context.destination) { const a = this.context.createAnalyser(); a.fftSize = 32768; con.call(this, a); taps.push(a); } return con.call(this, z, ...r); };
  window.pegel = () => { let m = 0; for (const a of taps) { const d = new Float32Array(a.fftSize); a.getFloatTimeDomainData(d); let s = 0; for (const x of d) s += x * x; m = Math.max(m, Math.sqrt(s / d.length)); if (Number.isNaN(s)) return NaN; } return m; };
  Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' } });
  const st = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state').get; Object.defineProperty(AudioContext.prototype, 'state', { get() { const s = st.call(this); return window.unterbrochen && s === 'suspended' ? 'interrupted' : s; } });
});
await p.goto('file://' + path.resolve(process.env.HTML || 'dist/index.html')); await p.waitForFunction(() => window.__t?.ctx && document.getElementById('load').hidden, null, { timeout: 120000 });
const lauf = (ms = 1500) => p.evaluate(async ms => { const r = __t.renderer, real = r.render; r.render = () => {}; const e = performance.now() + ms; while (performance.now() < e) { __t.tick(1 / 60); await new Promise(f => setTimeout(f, 16)); } r.render = real; return { pegel: pegel(), ton: __t.ctx.audio.ac?.state }; }, ms), laut = r => r.ton === 'running' && r.pegel > 0.001;
await p.touchscreen.tap(...await p.evaluate(() => { const e = document.getElementById('go'); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })); await p.waitForFunction(() => document.getElementById('menu').hidden);
let r = await lauf(); ok('Ton nach dem Start', laut(r), r); ok('als Medienwiedergabe angemeldet', await p.evaluate(() => navigator.audioSession.type) === 'playback');
await p.evaluate(() => __t.board()); r = await lauf(); ok('Ton im Boot', laut(r), r);
await p.evaluate(() => { __t.ctx.shanty.begin(0); }); r = await lauf(3000); ok('Ton beim Trommeln', laut(r), r);
await p.evaluate(async () => { window.unterbrochen = true; await __t.ctx.audio.ac.suspend(); }); ok('unterbrochen', await p.evaluate(() => __t.ctx.audio.ac.state) === 'interrupted');
await p.touchscreen.tap(590, 400); await p.waitForTimeout(400); ok('Berührung weckt den Ton', await p.evaluate(() => __t.ctx.audio.ac.state) === 'running'); r = await lauf(); ok('Ton nach der Unterbrechung', laut(r), r);
await b.close(); process.exit(fail ? 1 : 0);
