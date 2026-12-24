import { build } from 'esbuild';
import fs from 'node:fs';
const node = process.argv[2] === 'node';
if (node) await build({ entryPoints: ['src/core/index.js'], bundle: true, format: 'esm', outfile: 'dist/core.mjs' });
else {
  const r = await build({ entryPoints: ['src/game/main.js'], bundle: true, format: 'iife', write: false, target: 'es2022', charset: 'utf8', minifySyntax: true, minifyWhitespace: true, legalComments: 'inline' });
  const js = r.outputFiles[0].text.replaceAll('</script', '<\\/script');
  const html = fs.readFileSync('src/index.html', 'utf8').replace('/*CSS*/', () => fs.readFileSync('src/style.css', 'utf8')).replace('/*JS*/', () => js);
  fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/index.html', html); console.log('dist/index.html', (html.length / 1024) | 0, 'KB');
}
