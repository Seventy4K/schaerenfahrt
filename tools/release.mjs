// Fertigen Bau zum Veröffentlichen ablegen: index.html, dieselbe Datei unter v/<Kennung>/ und stand.json. node tools/release.mjs (nach build.mjs)
import fs from 'node:fs';
const KEEP = 40, html = fs.readFileSync('dist/index.html', 'utf8'), stand = fs.readFileSync('dist/stand.txt', 'utf8').trim(), old = fs.existsSync('stand.json') ? JSON.parse(fs.readFileSync('stand.json', 'utf8')) : {};
const list = [stand, ...(old.versionen || []).filter(v => v !== stand)]; // ältere Versionen bleiben liegen, damit laufende Koop-Runden weitergehen
fs.mkdirSync(`v/${stand}`, { recursive: true }); fs.writeFileSync('index.html', html); fs.writeFileSync(`v/${stand}/index.html`, html); for (const v of list.slice(KEEP)) fs.rmSync(`v/${v}`, { recursive: true, force: true });
fs.writeFileSync('stand.json', JSON.stringify({ stand, versionen: list.slice(0, KEEP) }) + '\n'); console.log('Stand', stand);
