// Prüft, dass Fingerspreizen und Doppeltippen die Seite nicht vergrößern: node tools/zoom.mjs (nach dem Bauen, HTML= für eine andere Datei)
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await (await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true })).newPage(); let fail = 0; p.on('pageerror', e => { fail++; console.log('FEHLER', e.message); });
await p.addInitScript(() => { window.__hold = true; localStorage.setItem('schaerenfahrt-1', '{"quality":"niedrig"}'); }); 
const html = fs.readFileSync(path.resolve(process.env.HTML || 'dist/index.html'), 'utf8').replace(',maximum-scale=1,user-scalable=no', ''); await p.route('http://spiel.test/', r => r.fulfill({ contentType: 'text/html', body: html })); await p.goto('http://spiel.test/'); await p.waitForFunction(() => window.__t?.ctx && document.getElementById('load').hidden, null, { timeout: 90000 });
// Ohne user-scalable=no, so wie iOS es behandelt
const cdp = await p.context().newCDPSession(p);
const scale = () => p.evaluate(() => visualViewport.scale), ok = (n, v, i) => { if (!v) fail++; console.log(v ? 'ok    ' : 'FALSCH', n, i ?? ''); };
const pinch = async () => { const t = (type, d) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ id: 1, x: 690 - d, y: 400 }, { id: 2, x: 690 + d, y: 400 }] }); await t('touchStart', 40); for (let d = 60; d <= 300; d += 30) await t('touchMove', d); await t('touchEnd'); await p.waitForTimeout(300); };
const probe = async n => { await pinch(); let s = await scale(); ok(n + ': Spreizen', s < 1.02, s); await p.touchscreen.tap(700, 400); await p.touchscreen.tap(700, 400); await p.waitForTimeout(400); s = await scale(); ok(n + ': Doppeltippen', s < 1.02, s); };
await probe('Menü'); ok('iOS-Geste gesperrt', await p.evaluate(() => { const e = new Event('gesturestart', { bubbles: true, cancelable: true }); document.getElementById('menu').dispatchEvent(e); return e.defaultPrevented; }));
await p.evaluate(() => document.getElementById('go').click()); await p.evaluate(() => { __t.tick(1 / 60); }); await probe('Spiel');
await p.evaluate(() => { document.getElementById('map').hidden = false; }); await probe('Karte');
console.log(fail ? `${fail} Fehler` : 'alles in Ordnung'); await b.close(); process.exit(fail ? 1 : 0);
