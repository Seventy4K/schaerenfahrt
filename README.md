# Heimvind: erster Playtest

Spielen: https://seventy4k.github.io/schaerenfahrt/ (Maus und Tastatur nötig). `index.html` ist das fertige Spiel und läuft auch offline. Bauen aus dem Quellcode: `npm install`, dann `npm run build`, danach `dist/index.html` nach `index.html` kopieren.

Aufbau: `src/core` reine Spiellogik (Weltgenerierung, Meer, Wind, Boot, Kampf; läuft auch ohne Grafik), `src/game` Darstellung mit three.js, `src/data` alle Tuning-Werte als JSON, `INTERFACES.md` Schnittstellen.
Prüfen: `node test/sea.test.mjs`, `node test/combat.test.mjs`, `node test/sealife.test.mjs`, `node test/world.stats.mjs 50`, `node tools/shots.mjs <ordner>`, `node tools/play.mjs <ordner> [fahrt]`, `node tools/sealife.shots.mjs <ordner>`.

Entscheidungen: Browser statt Godot, damit ein Link zum Testen reicht. Die Logik in `src/core` ist von der Grafik getrennt und lässt sich später übertragen.
Enthalten: 2 Biome, Seed-Welt mit Klima und Flüssen, kleines Segelboot, 2 Gegnerarten (Nahkampf und Schütze, Geschosse lassen sich zurückparieren), einzeln verteilt und erst in der Nähe erzeugt, Berge mit begehbaren Aufstiegen, lange Flüsse, Wäldchen, Karte deckt sich beim Erkunden auf, Dunst begrenzt die Sicht rund um die Figur (Werte in `src/data/sight.json`), Fernrohr auf V, Holz, Beeren, Lagerfeuer, 3 Runensteine, belebtes Meer (Treibgut, Wracks mit Truhe und Seekarte, Riffe, Nebelbänke, Fischschwärme, Möwen, Delfine, Wal), Mitpaddeln über vollem Segel (15 s, danach 60 s Pause).
Nicht enthalten (Backlog): weitere Biome, Wandelzone/Weltsturm, Bosse, Gezeiten.
Haus: fertiges Haus (N, 6 Holz, Umzug kostenlos) frei platzierbar, dazu je zwei Ruinen und Buchten als besondere Plätze. Regeln und Werte in `core/homesites.js` und `data/home.json`, Prüfung mit `node test/homesites.test.mjs` und `node tools/haus.mjs <ordner>`.
Kampfklänge: `src/game/hitSynth.js` (Berechnung der Klänge, ohne WebAudio) und `src/game/hitAudio.js` (Lautstärken, Serie, Waffen, Zurücknehmen der Umgebung). Prüfen: `node test/hitsynth.test.mjs`, `node tools/kampfklang.mjs` (im Spiel, nach dem Bauen), `node tools/klang.mjs <ordner>` (WAV zum Anhören).
Koop: bis zu 4 Spieler, Menü „Zusammen spielen“, Beitritt per Code oder Link. Verbindung direkt zwischen den Browsern (PeerJS), daher nicht im Claude-Artefakt, sondern über die Datei oder GitHub Pages. Alle brauchen denselben Stand (`__BUILD__`). Prüfung: `node test/coop.test.mjs` und `node tools/koop.mjs <ordner>`.
Ausrüstung: fünf Waffenarten (Tasten 1 bis 5) und Schilde in vier Stufen, Gegner lassen sie fallen, Besseres wird automatisch angelegt. Regeln `core/gear.js`, Modelle und Beute `game/weapons.js`, Werte `data/weapons.json`. Prüfen: `node test/gear.test.mjs`, `node tools/waffen.mjs <ordner> [blatt|hieb|spiel]`.
