// Lager der Bewohner über viele Welten prüfen: node test/folk.test.mjs [anzahl]
import { build } from 'esbuild'; import assert from 'node:assert';
await build({ stdin: { contents: "export * from './src/core/worldgen.js'; export * from './src/core/homesites.js'; export * from './src/core/folk.js'; export * from './src/core/foes.js';", resolveDir: '.' }, bundle: true, format: 'esm', outfile: 'dist/folk.mjs' });
const { generateWorld, findHomeSites, findCamps, assignFoes, granted, FOLK } = await import(new URL('../dist/folk.mjs', import.meta.url));
const n = +(process.argv[2] || 12), far = FOLK.map(() => []); let missing = 0, worst = 0; const d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
for (let i = 0; i < n; i++) {
  const w = generateWorld(i ? 'Test-' + i : 'Nebelholm-12'), s = findHomeSites(w), t = performance.now(), c = findCamps(w, s); worst = Math.max(worst, performance.now() - t); assert.deepEqual(c, findCamps(w, s));
  const foes = assignFoes(w); c.forEach((p, k) => { if (!p) return missing++; far[k].push(Math.round(d(p, w.start))); assert(w.heightAt(p.x, p.z) > 1.3, 'trocken'); assert(w.runes.every(r => d(r, p) > 30) && s.every(q => d(q, p) > 30), 'Abstand'); const g = foes.filter(f => d(f, p) < 22); assert(g.length > 0, 'bewacht'); assert(g.every(f => f.type !== 'urwurz'), 'machbar'); });
  if (c[0] && c[1]) assert(d(c[0], c[1]) >= 180);
}
const S = [{ type: 'bucht' }, { type: 'ruine' }], [runa, eskil] = FOLK;
assert(granted(runa, { site: 0 }, S) && !granted(runa, { site: 1 }, S) && !granted(runa, { site: -1 }, S) && !granted(runa, null, S) && granted(eskil, { site: 1 }, S)); assert(granted(runa, { site: -1 }, [S[1]]), 'ohne Bucht genügt jedes Haus');
console.log(n, 'Welten, fehlende Lager', missing, 'Entfernung', far.map((a, k) => `${FOLK[k].name} ${Math.min(...a)}..${Math.max(...a)}`).join(', '), 'Suche höchstens', Math.round(worst), 'ms'); assert(missing <= n * FOLK.length * 0.1);
