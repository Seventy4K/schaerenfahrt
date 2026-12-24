// NODE_PATH=/opt/node22/lib/node_modules node test/world.shot.mjs <zielordner> <seed> [qualität] [ansichten,…]
import { build } from 'esbuild'; import fs from 'node:fs'; import { createRequire } from 'node:module';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright'), [dir, seed, q = 'mittel', only] = process.argv.slice(2); fs.mkdirSync(dir, { recursive: true });
const js = (await build({ entryPoints: ['test/world.page.js'], bundle: true, format: 'iife', write: false })).outputFiles[0].text; fs.writeFileSync(dir + '/p.html', '<body style="margin:0"><script>' + js.replaceAll('</script', '<\\/script') + '</script>');
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] }), p = await b.newPage({ viewport: { width: 1200, height: 700 } }); p.on('console', m => /error|warn/i.test(m.type()) && console.log('KONSOLE', m.text().slice(0, 1500))); p.on('pageerror', e => console.log('FEHLER', e.message, e.stack?.slice(0, 400)));
p.setDefaultTimeout(200000); await p.goto('file://' + fs.realpathSync(dir) + '/p.html'); const w = await p.evaluate(([s, q]) => init(s, q), [seed, q]); console.log(JSON.stringify({ ms: w.ms, stats: w.stats }));
const s = w.start, dx = -Math.sin(s.heading), dz = -Math.cos(s.heading), wd = w.spawns[+process.argv[6] || 9], r = w.runes[0], rv = w.rivers[0] || [0, 0, 0, 0, 0, 0, 0, 0];
const V = {
  wiese: [s.x - dx * 45, s.z - dz * 45, 1.9, s.x - dx * 90 + dz * 25, s.z - dz * 90 - dx * 25, 6], steg: [s.x - dx * 7 + dz * 7, s.z - dz * 7 - dx * 7, 3, w.pier.x1, w.pier.z1, 0.6], stegsee: [w.pier.x1 + dx * 16 + dz * 9, w.pier.z1 + dz * 16 - dx * 9, 2.4, s.x, s.z, 3],
  wald: [wd.x, wd.z, 1.9, wd.x + 20, wd.z + 12, null], rune: [r.x + Math.sin(r.dir + .4) * 7, r.z + Math.cos(r.dir + .4) * 7, 2.2, r.x, r.z, r.y + 2.4], fluss: [rv[0] + 9, rv[2] + 9, 4, rv[0], rv[2], rv[1]],
  oben: [s.x - dx * 230, s.z - dz * 230, 110, s.x - dx * 60, s.z - dz * 60, 5, s.x - dx * 150, s.z - dz * 150], insel: [w.runes[1].x + 200, w.runes[1].z + 200, 60, w.runes[1].x, w.runes[1].z, w.runes[1].y],
};
for (const k in V) { if (only && !only.split(',').includes(k)) continue; const a = V[k].slice(); if (k === 'wald') [a[0], a[1]] = await p.evaluate(([x, z]) => ctx.terrain.collide(x, z, 3.2), a); if (a[5] == null) a[5] = await p.evaluate(([x, z]) => ctx.world.heightAt(x, z) + 3, [a[0], a[1]]); console.log(k, JSON.stringify(await p.evaluate(a => shot(...a), a))); await p.screenshot({ path: `${dir}/${k}.png` }); }
if (!only || only.includes('axt')) { // Bedienlogik: fällen, kollidieren, Beeren, Rune, dispose
  console.log('axt', JSON.stringify(await p.evaluate(() => {
    const T = ctx.terrain, w = ctx.world, S = w.start, near = t => T.objs.filter(o => t(o) && !o.gone).sort((a, b) => Math.hypot(a.x - S.x, a.z - S.z) - Math.hypot(b.x - S.x, b.z - S.z))[0], o = near(o => o.type === 'birke' || o.type === 'fichte'), x = o.x + 1.2, z = o.z, out = {};
    ctx.focus.set(x, o.y, z); T.update(0.016); out.hits = [1, 2, 3, 4, 5].map(() => { const h = T.hitTree(x, z, -1, 0, 2); T.update(0.1); return h && h.felled; }); for (let i = 0; i < 70; i++) T.update(1 / 30);
    window.fallCam = [o.x + 6, o.z + 9, 3, o.x - 3, o.z, o.y + 1]; const r = near(o => o.type === 'fels'), [cx, cz] = T.collide(r.x + 0.1, r.z, 0.4); out.push = +Math.hypot(cx - r.x, cz - r.z).toFixed(2) + ' soll ' + (r.r + 0.4).toFixed(2);
    const b = near(o => o.berries), it = T.nearestInteract(b.x, b.z, 1.5); T.take(it); out.beere = it.kind + ' danach ' + (T.nearestInteract(b.x, b.z, 0.1) === null); const R = T.runes[0], ru = T.nearestInteract(R.x + 1.5, R.z, 2.5); T.take(ru); out.rune = ru.label + ' ' + R.active + ' ' + (T.nearestInteract(R.x + 1.5, R.z, 2.5)?.kind ?? 'nichts'); for (let i = 0; i < 90; i++) T.update(1 / 30);
    out.steg = T.groundAt((w.pier.x0 + w.pier.x1) / 2, (w.pier.z0 + w.pier.z1) / 2); return out; })));
  console.log(JSON.stringify(await p.evaluate(() => shot(...fallCam)))); await p.screenshot({ path: dir + '/axt.png' }); await p.evaluate(a => shot(...a), V.rune); await p.screenshot({ path: dir + '/runeaktiv.png' });
  console.log('Update-Kosten ms', await p.evaluate(() => { const T = ctx.terrain, t0 = performance.now(); let mx = 0; for (let i = 0; i < 300; i++) { ctx.focus.x += 0.1; const a = performance.now(); T.update(1 / 60); mx = Math.max(mx, performance.now() - a); } return [(performance.now() - t0) / 300, mx]; }));
}
if (!only || only.includes('karte')) for (const l of ['karte', 'hoehe', 'feuchte', 'fluss', 'biome']) fs.writeFileSync(`${dir}/k_${l}.png`, Buffer.from((await p.evaluate(l => map(l), l)).split(',')[1], 'base64'));
await b.close();
