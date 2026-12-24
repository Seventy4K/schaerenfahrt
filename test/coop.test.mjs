// Koop-Nachrichten ohne Grafik: node test/coop.test.mjs
import assert from 'node:assert';
import { Track, angleTo, cleanName, codeFromHash, linkFor, newCode, nums, readCode, wins } from '../src/net/wire.js';
const code = newCode(); assert.match(code, /^[a-z2-9]{5}$/); const link = linkFor(code, 'https://x.io/spiel/#alt');
assert.equal(readCode(link), code); assert.equal(readCode(` ${code.toUpperCase()} `), code); assert.equal(codeFromHash(new URL(link).hash), code); assert.equal(codeFromHash('#anderes'), '');
assert.equal(cleanName('  <b>Sehr langer Name hier '), '<b>Sehr langer N'); assert.equal(cleanName(''), 'Wanderer');
assert.equal(nums([1, NaN], 2), null); assert.equal(nums([1, null], 2), null); assert.equal(nums('ab', 2), null); assert.deepEqual(nums([1, 2], 2), [1, 2]);
assert(Math.abs(angleTo(3.1, -3.1, 0.5) - Math.PI) < 1e-6);
assert(wins('raum', 'raum-ab12') && !wins('raum-b', 'raum-a'));
// schwankende Laufzeit (20 bis 70 ms) bei 50-ms-Takt: Ausgabe läuft gleichmäßig vorwärts
const T = new Track(110); let seed = 1; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, q = []; for (let i = 0; i < 100; i++) q.push([i * 50 + 5000 + 20 + rnd() * 50, i * 50]); q.sort((a, b) => a[0] - b[0]);
let last = null, k = 0, worst = 0; for (let t = 5000; t < 9800; t += 16) { while (k < q.length && q[k][0] <= t) { T.push(q[k][1], q[k][1], q[k][0]); k++; } const s = T.sample(t); if (!s) continue; const v = s[0] + (s[1] - s[0]) * s[2]; if (last !== null && t > 5600) worst = Math.max(worst, Math.abs(v - last - 16)); last = v; }
assert(worst < 12, `ruckelt: ${worst}`); console.log('ok, größter Ruck', worst.toFixed(1), 'ms');
