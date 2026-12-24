// Schiffsgestaltung ohne Grafik: node test/shipstyle.test.mjs
import assert from 'node:assert'; import { build } from 'esbuild';
const r = await build({ entryPoints: ['src/core/shipstyle.js'], bundle: true, format: 'esm', write: false }), S = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));
const n = S.cleanStyle(); assert.deepEqual(S.unpackStyle(S.packStyle(n)), n); assert.deepEqual(S.unpackStyle(null), n); assert.deepEqual(S.unpackStyle([99, -1, 'x', 1.5, null]), n); // Kaputtes wird normal
let q = 7; const rnd = () => (q = q * 16807 % 2147483647) / 2147483647; for (let i = 0; i < 500; i++) { const s = S.randomStyle(rnd); assert.deepEqual(S.unpackStyle(JSON.parse(JSON.stringify(S.packStyle(s)))), s); assert(S.contrast(s.tuchA, s.tuchB) >= 45); }
assert(S.has({ planken: 8 }, 'schilde') && !S.has({ planken: 8 }, 'bord')); console.log('ok');
