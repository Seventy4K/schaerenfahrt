# Heimvind – Vertrag zwischen den Modulen

Kleiner Browser-Playtest (three.js 0.188, WebGL2, ein einziges HTML ohne externe Dateien), nordisch inspiriertes Low-Poly mit starker Atmosphäre
(eigene Namen/Formen, nichts aus Valheim kopieren). Texte im Spiel: Deutsch mit echten Umlauten. Tuning-Werte in `src/data/*.json` (JSON-Import geht).
`src/core/*` = reine Logik ohne three/DOM (läuft in node). `src/game/*` = three.js. Import: `import * as THREE from 'three'`.

Koordinaten: x = Osten, z = Süden, y = oben, Meter, Meeresspiegel y=0. Raster 2016×2016 m, Mitte (0,0), N=673 Punkte, Zelle 3 m. Die Welt ist rund: `world.radius` 1000 m, befahrbar bis `world.edge` 985 m, fester Kern bis `world.core` 700 m. Grenzen immer aus `world` ableiten, nie als Zahl.
Heading h: Blick-/Bugrichtung = (-sin h, 0, -cos h) (three-Konvention, rotation.y = h, Modelle schauen nach -z).
Windrichtung `wind.dir`: rad, Wind weht NACH (cos dir, sin dir) in (x,z).

Fertig (nicht ändern ohne es zu melden): core/noise.js, core/ocean.js, core/wind.js, core/boat.js, data/*.json (eigene Werte in der eigenen Datei tunen ist ok).

## ctx (gemeinsames Objekt, main.js baut es)
{ scene, camera, renderer, world, ocean, wind, boat, boatView, player, enemies, terrain, water, sky, fx, audio, input, quality:'niedrig'|'mittel'|'hoch',
  time (Spielzeit s, läuft bei Pause/Hitstop nicht), day (0..1, 0.5=Mittag), paused, toast(text) (Mitteilung im Spiel, unsichtbar solange data/ui.json "mitteilungen" false ist), note(text) (Text der Oberfläche, immer sichtbar), nein(id) (geht gerade nicht: Ton, Anzeige zuckt), blende() (kurz dunkel), debug:{forces:boolean} }

## World  – core/worldgen.js   (Agent WELT)
`generateWorld(seedString, onProgress?) -> world` synchron, deterministisch, Ziel < 3 s:
 { seed, N, cell, half, H:Float32Array(N*N) Zeile=z, Spalte=x, forest:Float32Array 0..1 (0=Wiesenland, 1=Dunkelwald, weich),
   moisture, flow, river (0..1 Flussnähe), upliftMap, windDir (rad, vorherrschender Wind),
   heightAt(x,z)  exakt auf den gerenderten Dreiecken, außerhalb -40;  normalAt(x,z)->[x,y,z];  forestAt(x,z);  riverAt(x,z);
   rivers:[{points:[[x,y,z,breite],...]}]  y = Wasseroberfläche,
   start:{x,z,heading}, pier:{x0,z0,x1,z1,width,y} (Steg vom Ufer ins tiefe Wasser), boatSpot:{x,z,heading} (Tiefe > 1.6 m, am Stegende seitlich),
   runes:[{x,z,y,name,island}] (3 Stück, möglichst auf anderen Inseln als Start, Aussichtspunkte, vom Meer aus erreichbar),
   enemySpawns:[{x,z}] (~14, nur Dunkelwald, >130 m vom Start, einzelne nahe Runen),
   objects:[{id,type,x,y,z,s,rot,r}] type: 'fichte'|'birke'|'laubbaum'|'fels'|'busch'(Beeren)|'totholz'; r=Kollisionsradius (0=keiner),
   stats:{land,forest,islands,ms,valid,notes[]} }

## Terrain – game/terrain.js  (Agent WELT)
`class Terrain { constructor(ctx); update(dt); 
  collide(x,z,radius) -> [x,z]  (schiebt aus Bäumen/Felsen/Runensteinen heraus);
  groundAt(x,z) -> max(Gelände, Steg);
  hitTree(x,z,dirx,dirz,range) -> null | {type, felled:boolean, x,y,z}  (Axttreffer, 4 Schläge fällen, Baum fällt sichtbar um und bleibt weg);
  nearestInteract(x,z,range) -> null | {kind:'beeren'|'rune', index, label, x,y,z};
  take(interact)  (Beeren gepflückt: Beeren weg; Rune: leuchtet dauerhaft);
  heightTexture: THREE.DataTexture (RedFormat, FloatType, NearestFilter, N×N, Texel (i,j) = Vertex), dispose() }`
`drawMap(canvas, world, layer, {player:{x,z,heading}, boat, runes, windDir})` layer: 'karte'|'hoehe'|'feuchte'|'fluss'|'biome'.

## Meer, Boot, Himmel – game/water.js, game/boatView.js, game/sky.js  (Agent MEER)
`class Water { constructor(ctx); update(dt) }` liest ctx.ocean (WAVES), ctx.wind (gx,gz,gustAmp), ctx.terrain.heightTexture, ctx.sky.uniforms.
`class BoatView { constructor(ctx); update(dt); group (folgt boat.pos/boat.q); seat: THREE.Object3D (Sitzplatz am Heck, Figur wird dort gezeigt); }` Rumpf, Mast, Rahe/Baum + Segel (bauscht sich, killt bei luff, Reffstufen), Ruderpinne, Riemen, Windfahne (scheinbarer Wind), Kielwasser/Gischt, Kraftpfeile bei ctx.debug.forces.
  Physik-Rumpf: Länge 6 (z -3..3), Breite 2.1, Boden y≈-0.34, Bordwand bis ≈0.6. Mast bei z≈-0.6. Baumwinkel boat.boom: Segelsehne vom Mast = (sin boom, 0, cos boom) lokal.
`class Sky { constructor(ctx); update(dt); uniforms:{uSunDir,uSunColor,uZenith,uHorizon,uFog:Farbe, uFogDensity, uStorm}; sun: DirectionalLight (Schatten folgt ctx.focus: Vector3); }` Tag/Nacht aus ctx.day, Wolken, Sterne, Sturm-Verdunklung nach wind.speed, setzt scene.fog = FogExp2 (gleiche Farbe wie Horizont, Dichte ~0.0011..0.003).

## Figur, Kampf, Ton – core/combat.js, game/player.js, game/enemies.js, game/fx.js, game/audio.js  (Agent FIGUR)
`class Player { constructor(ctx); update(dt); updateCamera(dt); pos:Vector3 (Füße); heading; yaw,pitch (Kamera); hp,stamina,posture; mode:'land'|'schwimmen'|'boot'|'tot';
   food (Beeren), wood; board(), leave(x,z); damage(...); respawn(x,z,heading); }`
  Figur aus Primitiven mit prozeduralen Animationen (Laufen, Sprint, Sprung, Rolle, Axthieb, Block, Schwimmen, Sitzen/Steuern). Third-Person-Kamera, Kollision mit Gelände.
  Ausweichen: `player.roll = {t, x, z, step}` für Rolle (C, Alt) und Ausweichschritt (Q, E, `step: true`), Werte in `combat.json` unter `player.dodge`, Bewegung in `evade.js`. Im Koop reist der Schritt als Bit 16 der Zustandsbits mit.
  Reaktion und Abbruchpunkte: `player.response` in `combat.json`. Übergänge: Zielhaltung wechselt sofort, `inertia.js` lässt den Abstand ausklingen. Neue Haltungen über `_transition` anmelden, nach Ortswechseln `inertia.reset()`.
  Prüfen: `node tools/anim.mjs <ordner> ruck schutz` misst Ruckler je Waffe sowie Schutzzeit, Weg und Kosten.
  Im Boot: Figur sitzt auf ctx.boatView.seat, Kamera umkreist das Boot weiter weg (~11 m).
`class Enemies { constructor(ctx); list; update(dt) }`, `class Fx { constructor(ctx); update(dt); sparks(p); splinters(p); hitstop(ms); shake(a); hitScale (0..1 Zeitfaktor) }`,
`class Audio { constructor(ctx); unlock(); update(dt); play(name, opts) }` synthetisiert (WebAudio): Wind, Wellen, Rumpfrauschen, Schritte, 'hack','baum','parry','perfekt','block','treffer','tot','rune','beere','cue_leicht','cue_schwer','cue_unblockbar'.
Kampf: `play('treffer', { pitch, big, weapon, tier })`, big = Konter, Hinterhalt, Haltungsbruch oder Todesstoß; weapon = 'axt'|'schwert'|'speer'|'keule'|'messer', ab tier 2 mit Metallanteil. 'parry' und 'perfekt' lesen die Serie aus `player.def.chain`.

## Input (main.js)
input: { down:Set<code>, pressed:Set<code> (nur dieses Frame), mdx,mdy (Mausbewegung px), wheel, buttons:{left,right}, clicked:{left,right} (dieses Frame) } – code = KeyboardEvent.code.
An Land: WASD, Shift sprinten, Space springen, linke Maus Axt, rechte Maus Schild (Timing = Parry), KeyC/AltLeft ausweichen, KeyF interagieren (main), KeyR Beeren essen, KeyB Lagerfeuer (main).
Im Boot (main.js steuert boat.*): A/D Ruder, W/S Segelstufe bzw. rudern, Q/E Schot, T Auto-Trimm, F aussteigen. Player darf im Modus 'boot' keine Tasten auswerten, nur Mausblick.

## Ablauf je Frame (main.js)
wind.update → ocean.setSea → Boot-Physik (fix 120 Hz) → player.update → enemies.update → player.updateCamera → terrain/boatView/water/sky/fx/audio.update → render

Regeln: 60 fps auf normaler Notebook-GPU (Instancing, kaum Allokation pro Frame). Keine alert/confirm. Keine externen Dateien. Modul verträgt fehlende ctx-Partner (`ctx.fx?.sparks`).
Nur die eigenen Dateien schreiben. Kopfloser Chrome: playwright liegt global (`NODE_PATH=/opt/node22/lib/node_modules`, `/usr/bin/google-chrome`, Flags `--use-angle=swiftshader --enable-unsafe-swiftshader`), nur einzelne Frames rendern, kein laufender Loop. 

## Belebtes Meer – core/sealife.js, game/seaLife.js, data/sealife.json
`new SeaLayout(world)` verteilt Treibgut, Wracks, Riffe, Schwärme und Nebelbänke deterministisch aus dem Seed; ändert die Welt nicht. `heightAt(x,z)` = Gelände plus Felsen/Wrackteile (nur Boot), `collide`, `solidNear(x,z,d)`, `isSea(x,z)`, `fogAt(x,z)`.
`ctx.seaLife = new SeaLife(ctx, layout, gespeicherteWracks)`: `update(dt)` direkt NACH sky.update (hebt die Nebeldichte), `scan()`/`take()` Interaktion mit F, `drawMap(canvas)` nach drawMap, `save()` = geborgene Wracks (Spielstand-Feld `sea`).
Proviant: `boat.schub` (core/proviant.js: `start(d)/stop()/tick(dt)`, `on`, `left`, `ready`), Kraft in `boat.step`, gemessen an der Fahrt davor. `ctx.vorrat` (game/proviant.js: `n`, `add(k)`, `use()`, `sweep()`), Spielstand-Feld `proviant`. `boat.pull` = sichtbarer Riemenschlag.

## Zuhause – core/homesites.js, game/homestead.js, data/home.json
`findHomeSites(world) -> [{type:'ruine'|'bucht', x,z,y,heading,name, boat?}]`, `checkSpot(world,{x,z,heading}) -> {ok,reason,floor,low,uneven}`.
`class Homestead { home, sites, placing; toggle(); aim(dt); interact(x,z); spawn(); update(dt); camera(); drawMap(canvas); save(); load(s) }` als ctx.home. Setzt sich selbst als `terrain.structures`; Terrain fragt dort `groundAt`, `collide` und `covers` (kein Gras) ab.


## Koop – net/room.js, net/wire.js, game/coop.js, data/coop.json
Stern: Gast verbindet sich mit dem Gastgeber (Name = Code), der reicht Nachrichten weiter. Jeder rechnet eigene Figur, eigenes Boot und die Gegner, die er geweckt hat (`e.far` = Gegner gehört einem Mitspieler, `e.nid` = gemeinsame Nummer).
Alle 50 ms `s`: `p` Figur (32 Zahlen, `sendState`; die letzten 6 sind der Platz an Bord), `b` Boot (26), `e` eigene Gegner. Der Gastgeber schickt jede Sekunde zusätzlich `w` (Zeit, Tag, Wind, Seegang; `worldRow`/`world`). Neue gemeinsame Zustände (Sturm, Wetter): dort Felder anhängen und `WORLD` erhöhen.
Welt entsteht bei allen aus dem Seed. Einmalige Änderungen (Baum, Rune, Feuer, Haus, Tageszeit) gehen als `tat` über `coop.op(k, zahlen)` und werden in `act` angewendet; was Nachzügler brauchen, zusätzlich in die Nachricht `welt` aufnehmen (`heard`, `welcome`).
Mitspieler = `Figure extends Player` mit `ctx`-Ableitung ohne Eingabe: `show()` setzt die übertragenen Felder, danach läuft das normale `_animate`. Neue Animationen wirken also von selbst, wenn sie nur diese Felder lesen. Gestalt: `new Player(ctx, look)` → `buildWanderer(look)`, `look = data.looks[platz]` mit `design` 0/1; Platz 0 = Gastgeber, vom Gastgeber vergeben, bei allen gleich.
Boote der anderen: `ctx.otherBoats` (BoatView), Wasser schneidet bis zu `maxPlayers` Rümpfe aus. Treffer auf die eigene Figur prüft nur der eigene Rechner, Treffer auf fremde Gegner gehen als `schlag` an den Besitzer.
Bewusst einfach: Beeren, Wracks und erkundete Karte hat jeder für sich.

### An Bord – game/aboard.js, data/aboard.json
`ctx.aboard`: Decks aller Schiffe (eigenes und Mitspieler, `ships` = [{nr, boat, mate}], nr = Platz des Besitzers). Stehen und Laufen: `player.mode` bleibt 'land', `player.deck = {nr, boat, l}` mit dem Ort im Schiff; `carry` nimmt die Figur vor der Bewegung mit, `fence` ist die Bordwand (nur ein Sprung trägt darüber), `settle` erkennt An- und Vonbordgehen. `player.vel` ist an Deck relativ zum Schiff. Boden für Figuren ist `player._floor` (Gelände oder Deck), `_ground` bleibt reines Gelände.
Mitfahren: `player.mode === 'gast'`, `player.ride = {nr, idx, boat}`, Sitze aus `layout(ship).seats` (Bänke vor dem Mast). `player.hull` = das Schiff, auf dem man sitzt. Hilfe der Mitfahrer steht in `boat.help {hike, bail}`.
Gesendet wird der Ort im Schiff, nicht in der Welt, damit niemand auf dem Deck zittert. `ctx.coop.crew(zahlen)` erreicht alle auf demselben Schiff, Empfang über `ctx.onCrew(zahlen, mitspieler)`.
Prüfung: `node tools/koop-boot.mjs <ordner> [schiff ...]`.

## Ausrüstung – core/gear.js, game/weapons.js, data/weapons.json
`ctx.loot = new Loot(ctx)` (nach Player und Enemies). Gegner rufen beim Tod einmal `ctx.loot?.drop(typ, stufe 1..4, x, z, {sure?})`; Vorlieben je Gegner in weapons.json unter `loot.likes`. `place(art, stufe, x, z)` legt etwas Bestimmtes hin (z. B. Truhen). Art: axt, schwert, speer, keule, messer, schild.
`player.wp` = Werte der Waffe in der Hand (damage, startup, active, recovery, range, arcs, moves, chop, long ...). `takeHit(hit)` bekommt zusätzlich `weapon`, `tier`; 'schwung' in audio.play ebenso.
`loot.code` (0..79) = Waffe und Schild als eine Zahl, `ctx.dressGear(modell, code)` zieht sie einer Figur aus buildWanderer() an. Spielstand-Feld `gear`. `terrain.hitTree(..., power)`: Schläge je Treffer, 0 = nur nachsehen, ob ein Baum da ist.

## Wetter und Sturm – core/weather.js, core/wind.js, game/storm.js, data/weather.json
Wetter ist eine reine Funktion von (Seed, ctx.time): gleiche Uhr = gleicher Wind, Böen, Seegang, Regen, Blitze. `ctx.time` steht im Spielstand (`time`).
`new Wind(heightAt, prevailing, seed)`: Felder `speed, dir, gustAmp, squall, rain, dark, thunder (0..1), sea, seaDir, kind, coming, until`; `forecast()`; `save()`/`load(o)` nur nötig, wenn im Dev-Panel ein Wetter erzwungen ist, `load` darf oft kommen. `wind.local = (x, z, out) => {}` verändert den Wind örtlich (Wandelsturm).
`ctx.sky.stormBoost` 0..1 verdunkelt zusätzlich, `ctx.sky.flash` ist das Blitzlicht. `ctx.storm` (Regen, Blitz, Donner, Ansagen) läuft VOR sky.update.
Meer: 18 Wellen (`WAVE_N`), aktive zuerst im Uniform. `ocean.sample` liefert zusätzlich `br` (brechender Kamm 0..1).
Örtliche Wellen: `ocean.setPackets([{x,z,dx,dz,v,amp,len,long,wide,curve,flow}])`, höchstens 6, je Bild vor der Bootsphysik setzen; wirken in Physik und Bild gleich (`uPacket`).
Volllaufen: `boat.full` = Wasserstand 0..1. Der Tempoverlust folgt genau `flood.loss` (10 % Wasser kosten 5 %, 50 % kosten 30 %, 99 % rund 75 %) und wirkt über `pace`. `flood.fastest` begrenzt den Einbruch (Anteil je Sekunde), `flood.low` ist der Auftriebsverlust bei vollem Boot. Bei 1 beginnt `boat.sunk` (Sekunden) zu laufen, Ereignis `sinken`; nach `flood.goneAfter` setzt `sunken()` in main.js Crew und Boot nach Hause oder an den Steg. `boat.safe` (Menü, unverwundbar) verhindert das Sinken. Optionales Spielstandfeld `nass` (Prozent).

Boot: `water` (kg im Rumpf, schwappt nach Lee), `bail` (schöpfen), `hike` 0..1 (hinauslehnen), `events` [{type:'brecher'|'halse'|'kentern', power, side}] (main.js leert sie), `env.rain`. Werte in boat.json unter `breaker`, `flood`, `capsize.hold`, `sail.hikeOut/gybe/byLee`, `drag.plane`.
Kentern: Geradeaus wirft der Wind allein das Boot nicht um. `boat.risk` 0..1 = Kurve, deren Fliehkraft in Kipprichtung drückt (Anluven); sie hebt den Schutz auf und kippt mit. Werte in boat.json unter `steady`: heel/spill (Segel verliert Kippmoment), hold/stiff (Rumpf stützt sich ab), from/to (ab wann eine Kurve zählt), arm/max (Fliehkraft).

## Gegnerarten – core/foes.js, game/foes.js, data/foes.json
`assignFoes(world)` legt aus dem Seed fest, welche Art wo steht (Gelände, Entfernung vom Start; unter 260 m nur Stufe 1). Neue Art: Werte in foes.json, Klasse mit `Beast` oder `Wurzling` als Basis, in `TYPES` eintragen, am Ende der `TYPES`-Liste in coop.js anhängen. Beute genau einmal in `Wurzling.die()`, Stufe = `tier`. Geschosse: `SHOT` in enemies.js, alle parierbar.
Prüfen: `node test/foes.shoot.mjs <ordner> [arten]` (Bilder), `... <ordner> kampf,fahlwolf` (Kampfprobe).

## Wasserkreaturen – core/seamonsters.js, game/seaMonsters.js, data/seamonsters.json
`ctx.seaMonsters = new SeaBeasts(ctx, seaMap)`, je Bild `step(dt)` nach seaLife.update. Jäger (höchstens einer): rammfisch, seeschlange. Ortsfest: fangarme (`lairs`), quallen (`fields`). Großtiere: zugwal, riesenrochen; sie setzen über `packets()` die Wellen für `ocean.setPackets`, Schub und Bremsen kommen allein aus der Bootsphysik. `call(art, boot)` ruft eine Art herbei.
Koop: Der Gastgeber rechnet, `snapshot()` geht alle 150 ms an Gäste, `apply(s)` übernimmt. Treffer prüft jeder nur am eigenen Boot und meldet sie mit `coop.op('see', zahlen)`, beim Gastgeber `act(zahlen, mate)`. Leben sinkt durch Wasserkreaturen nie unter `minHp`.
Rammfisch: `kreis`, `zielen` (peilt), `fest` (Ziel `H.aim` steht, Ereignis `warnt`), `stoss`. Vom Einrasten bis zum Aufprall vergehen immer `react` Sekunden, er trifft nur im Umkreis `zone` um das Ziel. `mark()` liefert Ziel und Restzeit für den roten Ring, auch beim Gast. Quallenfelder: `site` prüft den Ort (nicht ändern, sonst wandern die Felder), `radius` und `spacing` verteilen die Quallen.
Wellenritt: Das Tier folgt nach der Begegnung dem Kurs des Reiters (`follow`, `center`), biegt vor flachem Wasser ab (`look`, `shoal`) und wartet in den ersten `sure` Sekunden auf langsame Boote. Wer mehr als `let` abdreht, verlässt die Welle. Wie lange ein Ritt auf echten Karten hält, misst `node tools/ritt.mjs [Fahrten je Karte] [Seeds] [Schiffe] [Art]`.

Orte für Fangarme, Quallen und Krabben kommen nur aus dem festen Kern (`world.core`), nicht aus dem Wandelring. Wellenhöhe je Art: `amp`; wer sie erhöht, muss `flow` mitziehen, sonst frisst das Wellental den Schub.
Breite Wellen: `gap` (Paketfeld in ocean.js, `lanes(l, gap)`) teilt die Front wie eine Interferenz in Kämme und ruhige Gassen (bei 0, ±gap, ±2 gap). `callGiant(art, boot, 'hinten'|'vorn')`; von hinten hält `pace()` das Tier knapp hinter dem Reiter, `riding(boot)` sagt, ob jemand auf der Welle reitet, `hold` zieht ihn sanft zur Kammmitte.
Alle Tempi richten sich nach dem Boot (`haste`, `pace`, `maxPace`, `lead`); wer Schiffe schneller macht, muss hier nichts ändern.
Wetterlage „Klar“: 10 % der Zeit (`clearShare` in weather.json), `wind.clear` 0..1, Sichtweite mal `clear` (3) aus sight.json.
Sichtweite: `near`/`far` in sight.json, im Boot mal `sea` (1,5), weich übergeblendet in haze.js.
Der frühere langsame Wal in seaLife.js läuft nur noch, wenn es `ctx.seaMonsters` nicht gibt.
Prüfen: `node test/seamonsters.test.mjs [Fahrten]`, `node tools/kreaturen.mjs <ordner> [namen]`, `node tools/koop-meer.mjs <ordner>` (Vermittler nötig).

## Wandelsturm und Wandelring – core/wandelsturm.js, game/wandelsturm.js, data/storm.json
Außerhalb von `world.core` wird das Land von einem Sturm neu erzeugt, der in 3600 s einmal herumzieht. Alles ist eine reine Funktion von Seed und Zeit `t = ctx.time + ctx.wandel.skip`; gleiche Zeit heißt gleiche Welt, auch nach einem Sprung.
Idee: Der Ring ist eine Schraube aus 12 Abschnitten je Umlauf, fortlaufend gezählt. Jeder Abschnitt hat eigenen Seed und geht weich in seine Nachbarn und den Kern über. Die einzige Naht liegt unter der Mittellinie des Sturms, umgebaut wird nur näher als 100 m daran (dort lebt niemand).
Kern: `new Wandelsturm(world)`: `at(t)`, `distance(x,z,t)` (zur Mittellinie, Wand bei 100 m), `eta(x,z,t)`, `sync(t)` schreibt H/forest/moisture/river um und liefert die Änderung `d` (box, objects, foes, wrecks, reefs, flotsam, live(slice), swept(x,z)), `prepare(t)` rechnet in kleinen Schritten voraus.
Spiel: `ctx.wandel = new Wandel(ctx, gespeichert)` (nicht `ctx.storm`, das ist das Unwetter) ganz zuletzt in build(): `update(dt)` nach der Figur und vor `sky.update`, `dist`, `near` 0..1, `fast` (Zeitraffer), `save()`/`load({skip})`, `catchUp()` (Zeitsprung sofort umsetzen, sonst verteilt über einige Bilder), `sweeps` (Funktionen, die nach jedem Umbau swept(x,z) bekommen), `drawMap`. Verteilt `d` an `terrain.reshape`, `seaLife.reshape`, `enemies.reshape`, `explore.forget`.
Kennungen im Ring: `o.id` und `spawn.i` ab 1.000.000, fest je Abschnitt; nie als Listenplatz benutzen. Start, Runen, Bauplätze, Flüsse und Haus liegen immer im Kern. Haken für andere: `ctx.wind.local`, `ctx.sky.stormBoost`, `ctx.god`, `ctx.abandon()` (Boot ohne Besatzung zurücklassen).
Verdeckung (game/sturmblick.js): Die Wand ist von der Sichtweite ausgenommen. Weil Berge im Dunst die Farbe dahinter annehmen und jenseits der Sicht fehlen, sucht `Sturmblick.update` je Bild und Blickrichtung die Geländekante bis zur Wand; darunter wird die Wand (auch im Dunstbild) nicht gezeichnet, und ein blasser Umriss zeigt den fernen Berg. Bäume zählen nicht mit. Ansehen: `node tools/sturmblick.mjs <ordner> [alt]`.
Gestalt (game/sturmform.js, nur Bild): oben Wolkenschirm (`canopy`, `height` in storm.json), in der Mitte die dunkle Wand bei `killAt`, unten ein Saum aus Staub (Land) und Gischt (Wasser), der auf dem Gelände liegt und bei `hurtAt` endet. Wer killAt oder hurtAt ändert, verschiebt Wand und Saum mit. `ridge(0)` verdeckt die Wand, `ridge(1)` den Saum. Ansehen: `node tools/sturmform.mjs <ordner> [namen]`.
Wer beim Aufbau Orte aus dem Seed bestimmt (Bauplätze, Wracks), darf nur den Kern abtasten, sonst hängt das Ergebnis vom Sturmstand ab.



## Schiffe – core/ships.js, data/ships.json, game/shipHull.js, game/shipyard.js
`SHIPS` in fester Reihenfolge (jolle, schnigge, langschiff, knorr; Nummer = Koop), `shipOf(nummer|id)`, `hullOf(ship)` → hl, hb, beamAt, sheerAt, keelAt, widthAt(t, y), point(t, s, side, off). `after` = Vorgänger für das spätere Freischalten, noch ohne Wirkung. `look` = Aussehen (Sitz, Duchten, Mast, Rigg, Kameraabstand).
`new Boat(env, ship)`, `boat.setShip(ship)`; `boat.ship` Nummer, `boat.d` Werte, `boat.style` frei für die Gestaltung. Physik misst mit `boat.d`, nie mit boat.json direkt. `sail.square` = Rahsegel (wechselt vor dem Wind ohne Patenthalse die Seite).
Sitz, Ducht davor, eigene Riemen und Waffenablage liegen auf jedem Schiff gleich zueinander (`look.seat`, Boden = Sitz + FLOOR). Wer den Sitz verschiebt, verschiebt alles mit; Player muss kein Schiff kennen.
BoatView: `ship, shape, mounts {bug, heck, goetze, laterne, masttop}, stemHead, sternHead, sailMat, sailSize, pennant, showSail, tiller, dispose()`. Schiffswechsel baut eine neue BoatView (`ctx.boatView` nicht zwischenspeichern) und ruft `ctx.styleShip?.(view)`.
`berth(world, d)` Liegeplatz am Steg je Größe, `floats(ctx, d, x, z, h)` genug Wasser. Koop: letzte Zahl der Bootszeile = Schiffstyp. Spielstand-Feld `ship` = id.


## Gegnerarten – core/foes.js, game/foes.js, data/foes.json
`assignFoes(world)` legt aus dem Seed fest, welche Art wo steht (Gelände, Entfernung vom Start; unter 260 m nur Stufe 1). Neue Art: Werte in foes.json, Klasse mit `Beast` oder `Wurzling` als Basis, in `TYPES` eintragen, am Ende der `TYPES`-Liste in coop.js anhängen. Beute genau einmal in `Wurzling.die()`, Stufe = `tier`. Geschosse: `SHOT` in enemies.js, alle parierbar.
Prüfen: `node test/foes.shoot.mjs <ordner> [arten]` (Bilder), `... <ordner> kampf,fahlwolf` (Kampfprobe).

## Wasserkreaturen – core/seamonsters.js, game/seaMonsters.js, data/seamonsters.json
`ctx.seaMonsters = new SeaBeasts(ctx, seaMap)`, je Bild `step(dt)` nach seaLife.update. Jäger (höchstens einer): rammfisch, seeschlange. Ortsfest: fangarme (`lairs`), quallen (`fields`). Großtiere: zugwal, riesenrochen; sie setzen über `packets()` die Wellen für `ocean.setPackets`, Schub und Bremsen kommen allein aus der Bootsphysik. `call(art, boot)` ruft eine Art herbei.
Koop: Der Gastgeber rechnet, `snapshot()` geht alle 150 ms an Gäste, `apply(s)` übernimmt. Treffer prüft jeder nur am eigenen Boot und meldet sie mit `coop.op('see', zahlen)`, beim Gastgeber `act(zahlen, mate)`. Leben sinkt durch Wasserkreaturen nie unter `minHp`.
Der frühere langsame Wal in seaLife.js läuft nur noch, wenn es `ctx.seaMonsters` nicht gibt.
Prüfen: `node test/seamonsters.test.mjs [Fahrten]`, `node tools/kreaturen.mjs <ordner> [namen]`, `node tools/koop-meer.mjs <ordner>` (Vermittler nötig).



## Schiffe – core/ships.js, data/ships.json, game/shipHull.js, game/shipyard.js
`SHIPS` in fester Reihenfolge (jolle, schnigge, langschiff, knorr; Nummer = Koop), `shipOf(nummer|id)`, `hullOf(ship)` → hl, hb, beamAt, sheerAt, keelAt, widthAt(t, y), point(t, s, side, off). `after` = Vorgänger für das spätere Freischalten, noch ohne Wirkung. `look` = Aussehen (Sitz, Duchten, Mast, Rigg, Kameraabstand).
`new Boat(env, ship)`, `boat.setShip(ship)`; `boat.ship` Nummer, `boat.d` Werte, `boat.style` frei für die Gestaltung. Physik misst mit `boat.d`, nie mit boat.json direkt. `sail.square` = Rahsegel (wechselt vor dem Wind ohne Patenthalse die Seite).
Sitz, Ducht davor, eigene Riemen und Waffenablage liegen auf jedem Schiff gleich zueinander (`look.seat`, Boden = Sitz + FLOOR). Wer den Sitz verschiebt, verschiebt alles mit; Player muss kein Schiff kennen.
Segelstufen: `boat.stage` ist die gewählte Stufe, `boat.hoist` (0..2) das Tuch, das wirklich steht. Jede Stufe braucht `sail.stageTime` Sekunden (boat.json, 3), beim Setzen wie beim Bergen; Segelkraft (`boat.cloth`) und Bild folgen `hoist`. Ohne Crew oder gekentert fällt das Tuch sofort. Mitspielerboote senden nur `stage`, BoatView rechnet den Übergang selbst.

Tempo: `pace` (boat.json, 2 für alle Schiffe). `boat.vel` und `tel.speed` sind echte m/s; Segel, Kiel, Ruder, Riemen und Widerstand rechnen mit Rechenfahrt = echte Fahrt / pace, die waagrechte Beschleunigung wird mit pace malgenommen. Alle Fahrten in boat.json/ships.json (hullSpeed, maxSpeed) sind Rechenfahrt. Krängung, Drehrate und Beschleunigungszeit hängen so nicht am Tempo, Wendekreis und Bremsweg schon. `buoyancy.surf` = Anteil des Wellenschubs, der mit pace wächst; `drag.glideMax`/`glideDrag` begrenzen das Gleiten.
BoatView: `ship, shape, mounts {bug, heck, goetze, laterne, masttop}, stemHead, sternHead, sailMat, sailSize, pennant, showSail, tiller, dispose()`. Schiffswechsel baut eine neue BoatView (`ctx.boatView` nicht zwischenspeichern) und ruft `ctx.styleShip?.(view)`.
`berth(world, d)` Liegeplatz am Steg je Größe, `floats(ctx, d, x, z, h)` genug Wasser. Koop: letzte Zahl der Bootszeile = Schiffstyp. Spielstand-Feld `ship` = id.
## Schiffsgestaltung – core/shipstyle.js, game/shipStyle.js, shipParts.js, shipSail.js, styleYard.js, data/shipstyle.json
`boat.style` = Platznummern in den Listen aus shipstyle.json (`muster, tuchA, tuchB, zeichen, farbe, holz, zier, bug, heck, goetze, laterne`, `planken` als Bitfeld). Immer ein neues Objekt setzen, nie Felder ändern: `ShipStyle.sync()` vergleicht das Objekt. Listen nur hinten erweitern.
`ctx.styleShip(view)` ruft BoatView am Ende des Konstruktors auf (eigene Boote und Mitspieler). Gelesen werden `view.mounts`, `shape`, `stemHead`, `sternHead`, `sailMat`, `sailSize`, `pennant`, `oars`, `geometry.userData.tag` (1 Planken, 2 Zierplanke, 3/4 Tuch A/B).
Neues Teil: Funktion in shipParts.js (Fuß im Ursprung, -z vorn, 0,9 m hoch) und Zeile in shipstyle.json. Neues Zeichen: `EMBLEMS` in shipSail.js. Keine Sonnenräder, Einzelrunen, Triskelen, Valknuts oder dunkle Zeichen auf heller Scheibe (Verwechslung mit rechtsextremen Symbolen).
Gespeichert je Schiffstyp in `store.schiffe[id]` (gilt für alle Welten). Koop: Feld `o` in der Nachricht `s`, bei Änderung sofort, sonst jede Sekunde. `view.showSail` zeigt das Segel gesetzt, solange das Fenster offen ist.




## Boss – core/arena.js, game/boss.js, game/bossFigur.js, game/bossKlang.js, data/boss.json
`ctx.boss = new Boss(ctx, gespeichert)` nach `ctx.home` und `ctx.wandel`; `update(dt)` direkt nach `wandel.update` (hebt `sky.stormBoost`). `arena` {x,z,y,heading} kommt allein aus dem Seed, liegt im festen Kern und steht auch in `world.arena` (`checkSpot` sperrt dort das Haus). Die Welt selbst bleibt unverändert, Bäume am Platz werden nur entfernt.
`interact(x,z)` -> {label, act} | null, `goal()` Zielzeile, `marker` für Kompass und Karte, `wind(o)` füllt nach dem Sieg flaue Winde auf (in main.js um `windAt` gelegt), `save()`/`load()` = {w: gewonnen, m: Leben}; Spielstand-Feld `boss`.
Tjalvar ist ein Gegner (`TYPES.ankertoter`, letzter Eintrag in coop.js, Kennung `NID`) und läuft über den normalen Gegnerabgleich. Kombos sind Ketten einzelner Angriffe (`next`/`link`), damit jeder Schlag einzeln abgeglichen und pariert wird. Perfekte Paraden werfen ihn nicht sofort um, sondern füllen seine Haltung. `e.extra` (letztes Feld der Gegnerzeile) überträgt den Landepunkt des Sprungs.
Koop-Tat `boss`: [1, Leben] Beginn, [2, 0] Sieg, [0, 0] Rückzug.
## Touch – game/touch.js, data/touch.json
`touch.on`/`input.touch` wahr, sobald ein Finger den Bildschirm berührt; ein Mausklick schaltet zurück. Bei Touch fängt `lock()` keine Maus ein.
`input.stick` = null oder {x, z (vorwärts +), m (Tempoanteil), q (Auslenkung 0..1)}, im Boot ist x das Ruder. Knöpfe schicken echte `keydown`/`keyup`-Ereignisse.
Neue Taste im Spiel: eine Zeile in `BUTTONS` (Knopf rechts, mit Bedingung) oder `MORE` (Liste hinter „Mehr“). Neue Überlagerung wie `yard`: Kennung in `update()` bei `live` ergänzen. Tastenhinweise in Meldungen: Ersatztext in `WORDS`, Hilfe in `HELP`.

## Biome – core/biomes.js, game/biomes.js
`world.dry`, `world.moor`, `world.forest`: Gewichte 0..1 je Rasterpunkt, Summe höchstens 1, der Rest ist Wiese. Abfragen: `dryAt(x,z)`, `moorAt(x,z)`, `forestAt(x,z)`. Der Wandelring schreibt alle drei Felder mit, auch in `world.base` nötig.
`world.pools`: [{x,z,y (Wasserspiegel),r}] nur im festen Kern. Als Gegenstand heißen Tümpel `tuempel` (s = Scheibenradius), auch im Ring: `terrain.poolsNear(x,z,r)`, `terrain.poolAt(x,z)` (Wasserspiegel oder -99), `terrain.shore(x,z)`.
Reihenfolge in worldgen: Runen und Gegnerplätze werden VOR Steppe und Moor gewählt und bleiben dadurch gleich wie früher. Das Moor ebnet danach Gelände ein (nur im Inselinneren, nie an Küste, Fluss, Pfad, Rune). Alles, was danach Plätze sucht (Haus, Boss), sieht das neue Gelände; der Bossplatz meidet das Moor.
Neue Bewuchsarten: schirmkiefer, dornbusch, felsturm, weide, latsche, gerippe, tuempel. Modelle in `MODELS2`.
Bodenkacheln: vierter Farbwert = Steppengewicht (warmer Fels im Shader).

## Bewohner – core/folk.js, game/folk.js, data/folk.json
`findCamps(world, sites) -> [{x,z,heading}|null]` je Eintrag in `folk.json/leute`, allein aus dem Seed, immer neben einem vorhandenen Gegnerplatz (die Wache). `granted(f, home, sites)`: Wunschplatz erfüllt; fehlt die Platzart in der Welt, genügt jedes Haus.
`ctx.folk = new Folk(ctx, gespeichert)` nach `ctx.home` und `ctx.boss`: `list` [{nr, f, camp, state, found, fig}], `interact(x,z)`, `update(dt)` nach `home.update`, `drawMap`, `save()`/`load(s)`. Zustände: 0 gefangen, 1 befreit (wartet am Steg), 2 eingezogen (bleibt auch nach einem Umzug). Spielstand-Feld `volk` (fehlt es, beginnt alles bei 0; Version bleibt 3).
Figuren sind `Mensch extends Player` ohne Eingabe. Gaben nach dem Ausruhen: `gifts()` hängt an `home.rest`.
Koop-Tat `volk`: [nr, Zustand]. Befreien darf jeder, den Einzug entscheidet der Gastgeber; sein Stand reist jede Sekunde in `x.volk` mit.

## Weiterspielen bei neuen Versionen – game/version.js, tools/weiter.mjs
Neue Spielstandfelder sind optional, fehlende bekommen einen Startwert. `SAVE` in main.js bleibt gleich, sonst verlieren Spieler ihren Fortschritt; geht es nicht anders, alte Stände beim Laden umrechnen. Gelände, Kennungen (Bäume, Gegner, Runen, Bauplätze) und Startplatz eines Seeds nicht verschieben. Das Spiel lädt keine weiteren Dateien nach und lädt sich nie von selbst neu. Koop-Nachrichten dürfen sich ändern, weil jede Runde bei einer Version bleibt; `hallo` und `version` in coop.js nicht.

## Trommellied und Handtrimm – core/takt.js, game/shanty.js, data/takt.json
Ablauf: Q (Touch: Knopf „Trommeln“) öffnet die Liedwahl (`shanty.wahl`), 1 2 3 wählen das Lied und schlagen danach die Trommeln. Lied 1 ist ruhig mit einer Trommel, Lied 2 mittel mit zwei, Lied 3 intensiv mit drei (`trommeln`). Q beendet das Lied. Trägt es, öffnet Q wieder die Wahl, dasselbe Lied behält den Bonus.
`Takt` rechnet ohne Grafik: `start(lied, at?)`, `press(0..2)`, `update(dt)`, `kn` (eigener Bonus, ganz oder gar nicht: an ab Stärke 0,3, aus unter 0,1), `trim(boat, dt)` liefert den Anteil Rumpfwiderstand, den guter Trimm abnimmt (`boat.ease`). `phase`: still, lied (mitmachen), traegt (läuft allein). Lieder stehen als Achtel in `takt.json` (1 tief, 2 mittel, 3 hell, 32 Schritte je Strophe). `gewinn` gilt je Takt und verteilt sich auf dessen Schläge.
`pace(boat, dt)` liefert `boat.song` in m/s: fest 4, 8 oder 16 kn beim Rudern und unter Segel, unabhängig von Schiff und Wind. `boat.js` rechnet alle Kräfte, als liefe das Wasser so schnell mit. Deshalb ändern sich Krängung, Trimm und Anströmung nicht, und der Bonus kippt das Boot nicht um. Ab 22° Krängung lässt er unter Segel nach und ist bei 36° null, auf Grund sofort weg. `boat.beat` legt den Riemenschlag auf die Zählzeiten. `zug` 0..1: Segel von Hand länger im Fenster von ±5° um `tel.best`.
Weitere Tasten im Boot: Schot auf Shift+Q und Shift+E, dazu Maustasten sowie KeyZ (Y) und KeyX. Am Touchgerät liegen die Trommeln unten rechts, die übrigen Bootsknöpfe rücken solange höher (`takt` in `BUTTONS`). Lehnen und Schot erscheinen nur bei gesetztem Segel (`state.wind`).
Koop: Tat `takt` = [0 bis 2 Trommel, 3 nur Stand; 0; Lied; Stelle in s; 1 = Bonus aktiv]. Wer in 70 m Nähe dasselbe Lied wählt, steigt im selben Takt ein. Ein Mitfahrer mit `mode === 'gast'` in 9 m Nähe treibt das Boot des Steuermanns an (es zählt das höhere Lied).


## Körperphysik – core/rigid.js, core/cloth.js, game/ragdoll.js, data/physics.json
`Rigid` (starre Körper, Gelenke mit Anschlag, Boden, Wände, Wasser) und `Cloth` (Stoffgitter) laufen ohne Grafik. `ragdoll.js` verbindet sie mit den Figuren:
`new Ragdoll(ctx, root, BAU.<bau>(modell), {vel, dir, side, kick, density, loose})`, danach `step(dt, movers)` statt der Animation; `free()` stellt die Gelenke zurück. Neuer Gegner mit eigenem Körperbau: Knochenliste in `BAU` ergänzen und `this.bau` setzen, sonst gilt 'mensch' (braucht pelvis, chest, head, arms, legs).
`e.corpse(dt)` in enemies.js ist der gemeinsame Todesfall (bleibt liegen, versinkt, `e.gone`). `this.lastBlow` merkt sich den letzten Schlag. Tjalvar behält seinen eigenen Untergang.
`Impact`: Federn für Hüfte, Brust, Kopf. `imp.hit(richtung, blickrichtung, wucht, seite)`; seite = -1..1, Schwungrichtung des Hiebs. Rein sichtbar, Steuerung, Trefferzeiten und Schaden hängen nie davon ab.
`Cape` ersetzt die alte Umhangrechnung, `cloth.reset()` nach Ortswechseln (Sprünge über 1,6 m erkennt es selbst). Jeder Rechner simuliert Körper und Stoff für sich, im Koop reist nichts davon mit.


### Stämme und Klingen (setzt auf Körperphysik auf)
- `src/core/timber.js`: `Log extends Rigid`, ein langer, sich verjüngender Zylinder. Tastet den Boden an neun Stellen ab, `env.solids(x,z,R)` liefert Hindernisse als Kapseln `{x,z,y0,y1,r}` (Fels, Baum, Stumpf) oder `{a,b,r,log}` (anderer Stamm). Auftrieb je Abschnitt. Werte: `physics.json/timber`.
- `src/game/logs.js`: `terrain.logs`, `fell(o,dx,dz)` kippt den Baum um die Schnittkante (Stab am Drehpunkt), löst ihn bei Berührung oder `snap` und übergibt Drehung und Tempo an `Log`. `at(p)` findet den Stamm an einem Punkt. `terrain.fell` behält Aufruf und Holzgewinn, deshalb bleibt der Koop-Vorgang `baum` unverändert; jeder rechnet den Stamm für sich.
- `src/game/clash.js`: `player.clash`. `blade(P,a,b)` prüft die Klinge im aktiven Teil gegen Fels, Runen, Bäume, Stämme und Mauern, nur wenn kein Gegner in Reichweite ist. `foe(P,e)` lässt die Waffe an Krabbenpanzer (`e.rang`) und Felsling abprallen. `Rebound` federt nur das Bild zurück, `atk.t` läuft unverändert weiter. Gegner: `bounce()` nach `result === 'block'`. Werte: `physics.json/clash`. Ton `klirr`.
- Neue Baumart: Eintrag in `ART` (logs.js) und in `CHOP` (terrain.js).
- Prüfen: `node test/physics.test.mjs`, `node tools/baeume.mjs <ordner> [folge]`, nach dem Bauen `node tools/klinge-spiel.mjs <ordner> [fels,baum,schild]`.

## Kraken und Schacht – core/hohlraum.js, game/abstieg.js, hoehle.js, kraken.js, schleier.js, data/hoehle.json
- `c.cave` (Abstieg) führt den Ablauf: `watch` (`hold` Sekunden auf dem Schatten, Halbmesser `shadow`, in der Mitte einer Lauerstelle; `stay` = Zeit darauf, `over` = Stelle) oder `call()` (Dev-Panel) → griff → warten → sturz → aufprall → erwachen → ufer → dock → bau → boot → tor (Lichtstrahl) → auf. `busy` = irgendwo im Ablauf, `drives` = Kraken hält das Schiff (Bootsphysik ruht), `on` = unten, `free` = Figur steuerbar. `abort()` geht jederzeit und bringt nach Hause.
- Laden ohne Ladebild: `buildCavity` ist ein Generator und rechnet ab dem Griff wenige ms je Bild, der Rest unter dem Schleier. Dort werden alle Objekte der Oberwelt unsichtbar (Ausnahmeliste in `hide()`) und ihre Rechnungen ausgelassen (`caveStep` in main.js). Shader werden vorab mit `compileAsync` übersetzt.
- Unten sehen Figur, Wasser, Effekte und Klang einen Ersatz-`ctx` mit Höhen der Höhle; der echte `ctx` bleibt. `c.boat`/`c.boatView` sind unten das neue Boot, das eigene Schiff liegt unverändert zu Hause (`cave.real.boat`).
- Ankunft: Im Zustand `erwachen` gleitet die Kamera in einer Bewegung vom Boden hinter die Figur, der Blick sinkt dabei nur. Kein Hinweis zum Hochschauen. Blickfang sind die Wracks in der Wand (`wrack.js`), je Welt per Strahl vom Aufwachplatz aus gesetzt.
- Klang unten (`game/hoehlenklang.js`, Werte `klang` in hoehle.json): Solange `audio.tief` gesetzt ist, schweigen in `audio.js` Wind, Brandung und Vögel, und `audio.rev` ist der lange Höhlenhall, den damit auch Schritte und Tiere bekommen. Wasserfälle klingen nach Nähe, dazu Tropfen, Ufer, Steinchen. Neue Klänge für unten ohne langes Rauschen bauen, das klingt nach Wind. `streicher()` setzt beim Hinausfahren in die Halle ein (`Halle.enter`, nur im Boot, höchstens alle `pause` Sekunden). Das Stück `data/streicher.mp3` baut `tools/streicher/streicher.py` aus Noten. Hörprobe: `node tools/hoehlenklang.mjs <ziel.mp3>`.
- Wrackteile: `spots()` in hohlraum.js sucht je Welt erreichbare, trockene Plätze; die Punkte in hoehle.json sind nur Wunschplätze. Der Schacht ist am Boden um `SHAFT.foot` weiter und läuft bis 120 m Höhe auf die normale Breite zu.
- Blick nach oben (player.updateCamera): Neigung bis 1,4; ab leichtem Blick nach oben rückt die Kamera über Boden und Wasser heran, statt anzusteigen.
- Spielstand: Unten wird „zu Hause mit eigenem Schiff“ gespeichert, dazu das Feld `tief` (nächster Punkt). Koop: Mitspieler sehen die Figur solange nicht, unten ist man allein.
- Haus unten (`huette.js`, Werte `hut` in hoehle.json): Treibholz und Steine liegen am Ufer verstreut (Schacht und Halle je ein eigener Satz, `cave.sites`). N wählt den Platz wie oben (`toggleHouse`, `aim`), `hutFit()` prüft ihn. Umziehen kostet nichts. Danach führt der Tod unten zu `fallen()` (aufwachen am zuletzt benutzten Haus) statt nach oben. `hutSpot()` sucht nur noch für alte Stände ohne `platz` einen Ort.
- Seitenkavernen im Schacht (`SIDES` in hohlraum.js): sieben Gänge in 36 bis 204 m Höhe, nur Kulisse. Der Fels kommt aus dem Feld, Wasser aus `side()`, das kalte Licht darin aus `glimmer()` (in die Punkte gerechnet, kostet im Bild nichts). Gänge müssen innerhalb von `ZONE.schacht` enden, sonst ist das Netz hinten offen.
- Große Halle (`halle.js`, Werte `halle`): `workHall()` rechnet sie ab dem Ufer nebenbei, `cave.halle.in` = Figur ist dort. Fest gesetzt sind Säulen (`PILLARS`), Wasserfälle, Lichtstrahl. Aus dem Seed kommen Umriss, Größe und Hügel des Landes (`lands()`), das Fahrwasser um x = 4 bleibt immer frei. Drei Feuer entzünden, dann mit dem Boot in den Lichtstrahl führt nach oben.
- Rundbild je Höhle: `game/rundbild.js` rechnet es aus `cave.seed` auf dem Gerät (`src/data/rundbild.wasm`, gebaut mit `tools/kulisse/wasm.sh` aus `kulisse.c`, Regeln in `roll1()`: Lage des Fluchtpunkts bis 43 Grad seitlich, zweiter Arm, Größe und Form der Tore, Hallen nach hinten weiter oder enger, Inseln, Felsbrücken, schräge Steilwand; `roll()` würfelt neu, wenn die Ferne verdeckt ist; Seed 0 = festes Bild). Start mit `buildHall()`, Stufen 1024, 2048, 4096 (bei „niedrig“ bis 2048), in bis zu vier Hintergrund-Fäden. `Kulisse` lädt die Streifen einzeln auf die Grafikkarte und blendet jede Stufe ein, vorher steht dort heller Dunst. Das fertige Bild liegt in IndexedDB `heimvind-rundbild` (die letzten 12). Nach Regeländerungen `BILD` erhöhen. Einzelheiten, die in einer Stufe kleiner als ein Bildpunkt wären, lässt `fein()` in `kulisse.c` weg, sonst wird das Bild körnig. Wo das Bild am Schirm vergrößert ist (vor allem hoch oben), glättet `weich()` in `kulisse.js` das Raster und legt feine Struktur darüber. `uGap` (Nebellücken) kommt aus dem Seed. Scheitert das Rechnen, kommt das feste Bild. Unter 50 Bildern je Sekunde rechnet nur noch ein Faden. Zeiten zeigt der Dev-Modus unter Leistung. Prüfen: `node tools/rundbild.mjs <ordner> 1280 720 <seed> neu|alt|aus`.
- Übergang zum Rundbild: `Kulisse.luft` ist das Rundbild klein und weich als Textur (`uLuft`, Stärke `uLuftK`), `air()` mischt es ein, dadurch lösen sich Fels, See und Fälle zur Kante hin (`uRim`) in die Farbe dahinter auf. `game/mittelgrund.js` stellt aus dem Seed Wandpfeiler, Klippen und Felsnadeln in den Abgrund, dazu die Fahrrinne: Stelen mit Licht, paarweise zum hellen Fluchtpunkt, als gäbe es dort einen Weg. Alles liegt relativ zur Kante (`plan.rim`, sonst `RIM.z`) und entsteht in `Hoehle.middle()`, sobald der Fluchtpunkt bekannt ist. `spray()` legt Gischtdunst an Kante und Felsfüße. Die Luft wird in `update()` gezeichnet: wer in Prüfungen `renderer.render` abschaltet, sieht sonst schwarzen Dunst.
- Abgrund und Kulisse: Bei `RIM.z` endet die Halle an einer Kante, der See läuft über eine flache Schwelle, daneben steht begehbarer Fels mit einer Nase auf jeder Seite (`rimAt(x)`). Der 50 m hohe Absturz (`RIM.drop`) gehört zur Raumfunktion und damit zum selben Netz, `brink()` legt nur das Wasser davor. `flood()` lässt das gezeichnete Wasser geschlossen über die Schwelle laufen. Prüfen mit `node tools/luecken.mjs [ordner] [seed] [teil/teile]`: Es sucht Löcher, durch die man den Hintergrund sieht. Die Rückwand am Eingang ist fest gesetzt (`NICHES`, `NOSES`, `ORGANS`, Tiefe über `backZ(x, y)`). Dahinter liegt ein vorgerechnetes Rundbild (`kulisse.js`, Kuppel im Unendlichen, eine Zeichnung). Farbe `src/data/kulisse.webp`, dazu `kulisse-daten.webp` mit Entfernung (R), Wasserfällen (G) und Gischt (B), damit Wasser und Wolken sich bewegen. Das Bild enthält nur weiche Wasserbahnen, die Strähnen zeichnet der Shader. Größenvergleich sind drei Wracks (`WRECK` in kulisse.c). Neu rechnen mit `sh tools/kulisse/backen.sh`, die Abbildung `dir()` dort und `MAP_GLSL` hier gehören zusammen. Hinter `uCut` zeichnet water.js kein Wasser.
- Wasserrand: `flood()` ruft `flut()` (`src/core/flut.js`). Es rechnet nur für die Zeichnung des Wassers eine eigene Tiefe: neben steilen Wänden reicht das Wasser zwei Rasterzellen in den Fels, und wo das sichtbare Felsnetz tiefer liegt als das Höhenraster (`boden()`), gilt das Netz. Sonst blieben Spalten oder eckige Löcher im See. Boot und Figur nutzen weiter `heights`. Die Welt endet in Form 3 erst bei 800 m (`edge`), sonst bei 400 m.
- Kamera im Fels: `terrain.clear(x, y, z)` gibt die Luft bis zum Fels in Metern (etwa, aus dem Feld, dazu Zapfen und Säulen). Ist es da, hält `player.updateCamera` die Kamera davor an, ohne Verzögerung. Prüfen: `node tools/kamera.mjs [ordner] [seed]`, wenige Treffer direkt an der Wand sind Rundung.
- Ohne Worte: Vom Griff des Kraken bis zurück nach oben unterdrückt `toast()` jede Einblendung, `body.stumm` blendet Zielzeile und Tastenhilfe aus. Es bleiben nur kurze Beschriftungen am Gegenstand (`prompt()`). Der Kopf des Kraken zeigt sich oben nicht, nur die Arme.
- Krakenstelle von oben (`game/fangkreis.js`): acht kleine Fangarme im Kreis (`ring`, `foot(l, k)`), in der Mitte der Schatten. Die Arme greifen nur an, hinab geht es allein über den Schatten. Ein Angriff gehört immer einem Arm des Kreises (`k`): Reicht er hin (`near`), schlägt er vom Platz aus, sonst taucht er ab und schießt neben dem Boot hoch. Nach `strikes` Angriffen ruhen die Arme (`rest`), der Schatten bleibt. Nach einem Griff ruht beides (`kraken.rest`). `cave.near()` (Dev-Panel „Zur Krakenstelle“) setzt das Boot davor.
- Nebel der Halle: `uVeil` 1 = dicht, 0 = offen. Er ist lange offen und zieht nur kurz dichter (`halle.fog`), drei Lücken bleiben immer frei (`GAP_GLSL` in kulisse.js), nach jedem Feuer sofort, und jedes Feuer drängt ihn dauerhaft zurück. Vorhänge in `curtains()`, dazu ändert sich die Dichte der Luft.
- Spielstand unten: `p`, `b`, `ship` bleiben „zu Hause“, damit ältere Fassungen damit umgehen können. Neu und freiwillig ist `tief` = { haus, platz, stoff, halle: { haus, platz, stoff, feuer }, ort, drin, teile, boot }. Mit Haus und `drin` baut `resume()` die Höhle beim Laden auf und setzt vor der Tür fort, nicht aber in Koop-Runden als Gast.
- Krakenstellen: Jede Stelle (`seaMonsters.lairs`, Nummer = Reihenfolge) hat ihre eigene Höhle. `caveSeed(seed, i, home)` gibt ihren Seed, `cave.seed` ist der aktuelle; alles unten rechnet damit, nie mit `ctx.world.seed`. Das Land der Halle würfelt `shape()` nach Regeln (`RULE`: Fahrwasser, Lichtstrahl, Durchfahrten und Kante bleiben frei). Das feste `LANDS` gilt nur für die Höhle aus älteren Spielständen.
- Form der Halle (`core/gestalt.js`): Ab Form 2 (dritte Zeile im Seed, `caveSeed(…, form)`) kommt die ganze Halle aus dem Seed. `stage(seed)` liefert den Raumplan, für alte Höhlen feste Werte: `lane(z)` Mitte des Fahrwassers, `way(x, z)` Abstand vom Fahrwasser samt Einfahrt, `W(z)`/`T(z)` halbe Breite und Höhe, `hull()` Hülle, `entry`/`canal` Einfahrt und Kanal, `light` Lichtstrahl, `ledges`, `niches`, `falls`, `stone`, `dip` (Neigung der Schichten), `enter(x, z)`. Nie `x = 4` oder `HALL.light` fest einsetzen, immer den Plan fragen. Fest sind nur der Kanal im Schacht und die Kante `RIM`; die Öffnung dort ist je Seed verschieden breit und hoch (`mouth`), zeigt aber immer nach -z, `cav.blick` bleibt 0.
- Form 3 (`FORM` in hohlraum.js, `plan.K` = 2): die Halle ist doppelt so lang und breit (`len`, `half`, Kante bei `plan.rim` = -558). Maße der Bühne in gestalt.js laufen über `big(a, b)`: a gilt für Form 2, b für Form 3, Form 2 darf sich nicht mehr ändern. Dazu kommen 8 bis 15 weitere Inseln, eine geschwungene Kante mit Landzungen (`plan.rimAt(x)`), eine gegliederte Abbruchwand (`plan.face`) und `plan.ramps`: Felsrücken, die von der Kante in Stufen hinab in den tieferen See führen (nur Kulisse, `[[x, z, y] …]` und halbe Breite `w`; `mittelgrund.js` stellt dort nichts hin). Das Höhenraster hängt an der Form: immer `HEIGHTS(seed)` nehmen. Der Fels liegt als Kacheln zu 190 m in der Szene (`tiles()` in hoehle.js), damit nur Sichtbares gezeichnet wird, `cell2` wird mit `weit` gröber.
- Felsen (`rocks()`): Pfeiler, Nadeln, Zähne, Platten, Bögen, Teller, Streben, alle in Richtung des gemeinsamen Schubs `push`/`tilt` gekippt. Land: Bauarten in `ARTEN`/`island()`, Uferland und Nehrungen in `coasts()`. Fahrwasser und Flugraum der Tiere werden am Ende freigeschnitten, egal was die Regeln daneben setzen.
- Häuser bleiben: `form` steht in `tief.weitere[i]`. Nur Höhlen mit Haus behalten ihre Form (fehlt das Feld: Form 1), alle anderen bekommen beim Laden die neueste (`FORM`), Funde und Feuer bleiben erhalten. Wer die Erzeugung einer Form ändert, verschiebt Häuser: dafür eine neue Form anlegen.
- Stimmung je Stelle: `cave.mood` aus `moods` in hoehle.json (tint = Farbe allen kalten Lichts, vein = Adern, fog = Dunst), je Welt anders auf die Stellen verteilt, leicht verwürfelt. `uTint` steckt in `AIR_GLSL`, neue Shader mit eigenen kalten Farben multiplizieren ihn dazu; warmes Licht (Laterne, Feuer) bleibt. `dye()` färbt Licht und Wasser.
- Säulen und Felsbögen je Stelle: `columns()` in hohlraum.js, nie auf Land. Sie haben einen festen Kern gegen das Rauschen. `buildCavity` lässt lose Brocken unter 100 Punkten weg.
- Stand je Stelle: `cave.caves`, `pick(i)` wählt, `sites`/`feuer`/`ort` zeigen auf die aktuelle. Im Spielstand steht die ursprüngliche Höhle wie bisher direkt in `tief`, die anderen in `tief.weitere[i]`, `tief.stelle` sagt, zu welcher Stelle die ursprüngliche gehört (-1 = keine). Fehlt es (alter Stand), wird es die nächste besuchte Stelle, so findet man ein altes Haus sicher wieder. Die Knöpfe im Dev-Panel gehen die Stellen der Reihe nach durch.
- Bootsplatz (`helling.js`): Am Strand liegt ein halb gebautes Boot, `slip()` sucht den Platz (`dock.beach` = Wunschtiefen z), `cave.dock` ist der gültige Platz, nicht `D.dock`. `grow(id)` baut Planken, Riemen oder Laterne an, in `bau` schließen die Planken den Rumpf, `slide()` lässt ihn ins Wasser rutschen und übergibt an das fahrbare Boot.
- Prüfen je Stelle: `STELLE=2 node test/hoehle.test.mjs`, `STELLE=2 node test/tiere.test.mjs`, `node tools/stellen.mjs <ordner> [breite] [höhe] [boot|hallen|stand]`, `node tools/gestalt.mjs <ordner>` (Bilder je Halle), `node tools/einfahrt.mjs <ordner> [breite] [höhe] [seed] [stelle]` (Bootsfahrt durch den Kanal).  Koop: `node tools/koop-stellen.mjs <ordner>` (Vermittler nötig).
- Prüfen: `node test/hoehle.test.mjs`, nach dem Bauen `node tools/hoehle.mjs <ordner> [breite] [höhe]` `node tools/huette.mjs <ordner> [breite] [höhe]` (Haus, Tod, Neuladen, alter Stand) und `node tools/kaverne.mjs <ordner> [breite] [höhe] [seed]` (Halle bis zum Lichtstrahl).

## Tiere der Halle – core/tiere.js, game/tiere.js, data/tiere.json
- `herd()` verteilt je Seed die Tiere auf west, ost und insel: nichts an der Einfahrt, nichts nahe Anlegeplatz, Feuer und Haus, nichts jenseits von `south` (davor liegt die Kante). `Halle` legt `Tiere` an und ruft `update`, solange die Halle sichtbar ist.
- `Tiere` erbt von `Enemies`, rechnet aber alles selbst: `all` = alle Tiere, `list` = was eine Klinge treffen kann. `cave.inner.enemies` zeigt darauf, `ctx.enemies` bleibt die Oberwelt. Alles hängt an `halle.group`, sonst blendet `hide()` es aus.
- Arten: Höhlenschrecke (umkreist, springt), Riesenolm (blind, hört nur: `hear` = Sprint, Gehen, Schleichen; geht ins Wasser), Nebelstelzer (friedlich, watet, grast, ruft; erst nach einem Treffer tritt er zu, Ziel für die Klinge sind seine vier Füße `Fuss`). Keine Fernkämpfer.
- `Schritte`: Füße stehen in Weltlage fest und setzen erst neu auf, wenn sie zu weit zurückbleiben. Für jede Zahl von Beinen nutzbar.
- `lootDown`/`lootUp` hängen Waffen und Beute beim Betreten und Verlassen um, Fundstücke der Oberwelt bleiben dort. `caveStep` ruft `c.loot.update`.
- Besiegte Tiere kommen beim nächsten Abstieg wieder, im Spielstand steht nichts davon.
- Prüfen: `node test/tiere.test.mjs`, nach dem Bauen `NUR=1,2,5 node tools/tiere.mjs <ordner> [breite] [höhe] [seed]` (NUR wählt Bilder am Anfang ihres Namens).

## Flieger und Nester – core/nester.js, game/flieger.js, data/flieger.json
- `colonies()` und `roosts()` suchen je Seed Fels an Decke, Wänden und Säulen (`ray()` durch `cav.sample`). `Tiere` legt damit `luft` (Schwärme, Dunstsegler, Nestbeutel) und die Nachtschwingen an.
- `Luft`: Glimmflügler hängen am Fels, brechen je Kolonie gemeinsam auf und kehren an denselben Platz zurück. Flug und Flügelschlag rechnet der Shader aus `uOut` (Anteil Flug, Richtung), auf niedriger Qualität halb so viele. Mit Seglern und Nestern zusammen vier Zeichenaufrufe. Es fliegt immer nur eine Kolonie (`launch`), selten von selbst (`rest`), nach Aufscheuchen (`startle(x, z, R)`) oder einmal je Ausfahrt weit voraus (`voyage`, nur nach Abstand und Fahrtrichtung, darum für jeden Seed). `bahn()` ist die Runde der Segler; wer Fels in die Halle setzt, prüft sie mit dem Test.
- `Segler` (game/segler.js), die beiden Dunstsegler: `air` = bahn, heim, jagd, anflug, aus, fall, boden, tot. Friedlich, bis `provoke()` sie reizt (Waffenwurf). Dann Sturz, Landung und Nahkampf, danach zurück auf die Bahn. Ein parierter Sturz endet taumelnd am Boden. Am Boden steht ein Stellvertreter (`Leib`) in `mgr.list`, den die Nahkampfwaffen treffen. Das Ruderboot rammen sie höchstens `boatPasses` Mal. Flügel, Zorn und Schwanz bewegt der Shader über `aZ` und `aW`.
- `Schwinge` (Nachtschwinge): `air` = hang, sturz, aus, boden, fall, heim. Hängt schlafend, stürzt auf die Figur, landet, kämpft zu Fuß und fliegt ans Nest zurück. Ein parierter Sturz endet immer taumelnd am Boden, ein Treffer beim Abflug holt sie herunter. Höchstens `maxDive` zugleich im Sturz. Kein Fernkampf.
- Bilder: `NUR=f,g,p,h` in tools/tiere.mjs (f Schwärme und Segler, r Kampf mit dem Segler an Land, s am Ruderboot, t Wurf auf andere Tiere, u Seil, g Nachtschwinge, p Parade, h Zeichenaufrufe). z-tritt nur einzeln mit `NUR=z`.

## Waffenwurf am Seil – game/wurf.js, game/seil.js, Werte `wurf` in data/weapons.json
- `player.wurf`: `phase` = null, holen, flug, fall, liegt, zurueck. KeyG wirft, KeyG (oder ein Schlag) holt ein. Solange `on`, sind Schlag und Waffenwechsel gesperrt. An Land überall, im Boot nur unter Tage. `_reset()` der Figur beendet den Wurf.
- `lure(e)`: wenig Schaden (`damage` mal Stufe, tötet nie), Lebensleiste auch auf Entfernung (`barT`), das Tier kommt allein. Ein Tier mit `provoke()` regelt den Rest selbst.
- `Seil`: Verlet-Kette, die Enden führt der Wurf, `slack` ist die Überlänge. Waffe und Seil liegen in `wurf.group` direkt in der Szene; diese Gruppe steht in der Liste der sichtbaren Dinge in abstieg.js `hide()`.

## Ton wach halten – game/tonwache.js
- Meldet den Ton in Safari als Medienwiedergabe an (Stumm-Modus schaltet ihn sonst ab) und weckt ihn bei jeder Berührung, Taste und Rückkehr auf die Seite. Zustände des AudioContext immer gegen 'running' prüfen, Safari kennt auch 'interrupted'.
- `audio.unlock()` muss direkt in der Nutzereingabe laufen, vor Vollbild und vor jedem await. Prüfen: `node tools/ton.mjs`.
