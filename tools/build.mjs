import { build } from 'esbuild';
import fs from 'node:fs'; import { createHash } from 'node:crypto';
const node = process.argv[2] === 'node';
if (node) await build({ entryPoints: ['src/core/index.js'], bundle: true, format: 'esm', outfile: 'dist/core.mjs' });
else {
  // Kennung des Stands: Mitspieler brauchen denselben
  const hash = createHash('sha1'), walk = d => fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1).forEach(f => f.isDirectory() ? walk(`${d}/${f.name}`) : hash.update(fs.readFileSync(`${d}/${f.name}`))); walk('src');
  const stand = hash.digest('hex').slice(0, 10);
  const r = await build({ entryPoints: ['src/game/main.js'], bundle: true, format: 'iife', write: false, target: 'es2022', charset: 'utf8', loader: { '.webp': 'dataurl', '.mp3': 'dataurl', '.wasm': 'binary' }, minifySyntax: true, minifyWhitespace: true, legalComments: 'inline', define: { __BUILD__: JSON.stringify(stand) } });
  const js = r.outputFiles[0].text.replaceAll('</script', '<\\/script');
  // px in rem, damit die ganze Oberfläche mit der Grundschrift wächst (game/ui.js). vw, vh und vmin meinen die Spielfläche (view in game/ui.js), nicht das Fenster. Bedingungen von @media bleiben.
  const css = fs.readFileSync('src/style.css', 'utf8').replace(/@media[^{]*|(\d*\.?\d+)(px|vw|vh|vmin)\b/g, (m, n, u) => !n ? m : u === 'px' ? `${+(n / 16).toFixed(5)}rem` : `calc(${n}*var(--${u},1${u}))`);
  const html = fs.readFileSync('src/index.html', 'utf8').replace('/*CSS*/', () => css).replace('/*JS*/', () => js);
  fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/index.html', html); fs.writeFileSync('dist/stand.txt', stand); console.log('dist/index.html', (html.length / 1024) | 0, 'KB');
}
