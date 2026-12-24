// Kampfklänge durch die echte Klangkette rendern: node tools/klang.mjs <ordner> [quellordner]. Schreibt je Klang eine WAV (Wind und Meer laufen mit).
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { build } from 'esbuild';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright'), out = process.argv[2], src = path.resolve(process.argv[3] || 'src'); fs.mkdirSync(out, { recursive: true });
const js = (await build({ stdin: { contents: `import { Audio } from ${JSON.stringify(src + '/game/audio.js')}; window.SpielAudio = Audio;`, resolveDir: src }, bundle: true, write: false, format: 'iife' })).outputFiles[0].text;
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const AT = 1, near = { x: 0, y: 1, z: -6 }, K = {
  parry: [['parry', { chain: 1 }]], perfekt: [['perfekt', { chain: 1 }]], block: [['block']], verletzt: [['verletzt']], bruch: [['bruch']], treffer: [['treffer', { pos: near }]], schwer: [['treffer', { pos: near, big: true }]], schwertEisen: [['treffer', { pos: near, weapon: 'schwert', tier: 3 }]], keuleStein: [['treffer', { pos: near, weapon: 'keule', tier: 1 }]], hack: [['hack']], stampf: [['stampf', { pos: near }]], ambiente: [],
  serie: [0, 1, 2].map(i => ['perfekt', { chain: i + 1 }, i * 0.55]), gemisch: [['perfekt', { chain: 3 }, 0], ['schwung', {}, 0.25], ['treffer', { pos: near, big: true }, 0.4], ['taumeln', { pos: near }, 0.4], ['treffer', { pos: near }, 1], ['treffer', { pos: near }, 1.01], ['zerfall', { pos: near }, 1], ['verletzt', {}, 1.6]],
};
const jobs = [[0.7, ''], [1, '-laut']].flatMap(([vol, tag]) => Object.entries(K).filter(([n]) => vol < 1 || ['perfekt', 'schwer', 'gemisch'].includes(n)).map(([name, ev]) => ({ vol, tag, name, ev })));
await Promise.all([0, 1, 2].map(async () => { const p = await b.newPage(); p.on('pageerror', e => { console.log('FEHLER', e.message); process.exitCode = 1; }); await p.goto('about:blank'); await p.addScriptTag({ content: js }); for (let j; (j = jobs.shift());) {
  const { vol, tag, name, ev } = j;
  const b64 = await p.evaluate(async ({ ev, AT, vol }) => {
    const ac = new OfflineAudioContext(2, 48000 * (AT + 4.6), 48000); let run = true; Object.defineProperty(ac, 'state', { get: () => 'running' }); const go = ac.resume.bind(ac); ac.resume = async () => {}; window.AudioContext = function () { return ac; };
    const cam = { position: { x: 0, y: 2, z: 0 }, matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } };
    const a = new SpielAudio({ camera: cam, player: { pos: { x: 0, z: 0 }, mode: 'boot' }, wind: { speed: 7 }, ocean: { height: 0.7 }, world: { heightAt: (x, z) => x > 0 ? -1 : 1 }, boat: { tel: { speed: 0 } } }); a.volume = vol;
    const t0 = performance.now(); a.unlock(); window.unlockMs = performance.now() - t0; a.update(0.016); for (const at of new Set(ev.map(e => e[2] || 0))) ac.suspend(AT + at).then(() => { for (const [n, o, dt = 0] of ev) if (dt === at) a.play(n, o); go(); });
    const r = await ac.startRendering(), L = r.getChannelData(0), R = r.getChannelData(1), f = new Float32Array(L.length * 2); for (let i = 0; i < L.length; i++) { f[2 * i] = L[i]; f[2 * i + 1] = R[i]; }
    const u = new Uint8Array(f.buffer); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s);
  }, { ev, AT, vol });
  const d = Buffer.from(b64, 'base64'), h = Buffer.alloc(44); h.write('RIFF'); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(3, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(384000, 28); h.writeUInt16LE(8, 32); h.writeUInt16LE(32, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40); fs.writeFileSync(`${out}/${name}${tag}.wav`, Buffer.concat([h, d]));
} console.log('unlock', Math.round(await p.evaluate(() => window.unlockMs)), 'ms'); }));
await b.close();
