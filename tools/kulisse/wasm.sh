#!/bin/sh
# Baut src/data/rundbild.wasm aus kulisse.c. Das Spiel rechnet damit das Rundbild jeder Höhle aus ihrem Seed (src/game/rundbild.js). Braucht: pip install ziglang
# Nach jeder Änderung an den Regeln BILD in src/game/rundbild.js erhöhen, sonst zeigen Geräte ihr gespeichertes altes Bild.
set -e; cd "$(dirname "$0")"
python3 -m ziglang cc -target wasm32-wasi -mexec-model=reactor -O3 -ffast-math -msimd128 -s kulisse.c -lm -o ../../src/data/rundbild.wasm
