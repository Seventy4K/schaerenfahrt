// Bilder: NODE_PATH=/opt/node22/lib/node_modules node test/sea.shots.mjs <ausgabeordner> [namen,…]   – vergleicht auch Shader- und JS-Wellen
import { build } from 'esbuild'; import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright'), here = path.dirname(fileURLToPath(import.meta.url)), out = process.argv[2] ?? '/tmp/sea', only = process.argv[3]?.split(',');
const js = (await build({ entryPoints: [path.join(here, 'sea.page.js')], bundle: true, format: 'iife', write: false })).outputFiles[0].text; fs.mkdirSync(out, { recursive: true });
const S = {
  tag: { day: 0.42, cam: [6, 3.6, 10] }, nah: { day: 0.6, cam: [-4.5, 2.2, 3.5], lookY: 0.8 }, bug: { day: 0.4, cam: [3.5, 1.7, -7], lookY: 1.2 }, innen: { day: 0.5, cam: [0.8, 3.4, 4.4], lookY: 0 },
  abend: { day: 0.735, cam: [6, 2.8, 9.5], heading: 1.9 }, gegenlicht: { day: 0.715, abs: null, cam: [3, 2.5, 11], heading: 1.75 }, nacht: { day: 0.0, cam: [5, 2.6, 10], heading: 0.2 }, nord: { day: 0.95, cam: [2, 1.6, 9], heading: 0.0, lookY: 4.5 },
  sturm: { day: 0.45, mode: 'sturm', stage: 1, cam: [7, 3.2, 11] }, sturmweit: { day: 0.5, mode: 'sturm', stage: 1, cam: [10, 14, 34] }, ruhig: { day: 0.3, mode: 'flaute', cam: [-6, 2.4, 9] },
  strand: { day: 0.45, abs: [-6, 5, -118], look: [16, 0, -145], fov: 60 }, kueste: { day: 0.55, abs: [-120, 28, -60], look: [20, 0, -170] }, hoch: { day: 0.5, abs: [-60, 60, 190], look: [-80, 0, 90] }, horizont: { day: 0.5, abs: [500, 6, 700], look: [900, 4, 900] },
  mond: { day: 0.02, cam: [3, 3, -10], heading: 0.3, lookY: 2.2 }, sturmnah: { day: 0.5, mode: 'sturm', stage: 1, sec: 17, cam: [-3.5, 2.6, 5.5], lookY: 0.4 }, heck: { day: 0.62, sec: 16, cam: [2.6, 2.4, 6.4], lookY: 0.5 }, morgen: { day: 0.262, cam: [-5, 2, 8], heading: -1.3 },
  ruderoben: { day: 0.5, stage: 0, row: 1, sec: 8.2, mode: 'flaute', cam: [-3, 5, 5], lookY: 0.2 }, ruderkurve: { day: 0.5, sec: 12, steer: 0.7, cam: [2, 9, 13] },
  kenter: { day: 0.5, capsize: 1.75, sec: 5, cam: [4, 3, 7] }, kraft: { day: 0.5, forces: true, heading: 2.1, cam: [5, 5, 8] }, rudern: { day: 0.5, stage: 0, row: 1, sec: 9.6, mode: 'flaute', cam: [5, 3.4, 5], lookY: 0.4 },
};
const br = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] }), pg = await br.newPage({ viewport: { width: 1280, height: 720 } });
pg.on('console', m => { if (m.type() !== 'log') console.log('[' + m.type() + ']', m.text().slice(0, 1500)); }); pg.on('pageerror', e => console.log('SEITENFEHLER', e.message));
await pg.setContent('<body></body>'); if (process.env.QUALI) await pg.evaluate(q => { window.QUALI = q; }, process.env.QUALI); await pg.addScriptTag({ content: js }); await pg.waitForFunction('window.ready', null, { timeout: 60000 });
for (const h of [0.5, 2.4]) { const r = await pg.evaluate(h => window.compareWaves(h, 123.4), h); console.log(r.m < 0.03 ? '  ok   ' : 'FEHLER ', `Shaderwelle = JS-Welle (Seegang ${h} m): größte Abweichung ${(r.m * 1000).toFixed(1)} mm bei ${r.top.toFixed(2)} m Höhe`); }
for (const [n, o] of Object.entries(S)) { if (only && !only.includes(n)) continue; const r = await pg.evaluate(o => window.shot(o), o); await pg.screenshot({ path: path.join(out, n + '.png'), timeout: 120000 }); console.log(n, `v=${r.tel.speed.toFixed(1)} Krängung=${r.tel.heel.toFixed(0)}° Zeichenaufrufe=${r.calls} Dreiecke=${r.tris} gl=${r.err}`); }
await br.close();
