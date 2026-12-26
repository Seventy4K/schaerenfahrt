#!/bin/sh
# Rechnet src/data/kulisse.webp (Farbe) und src/data/kulisse-daten.webp (R Entfernung, G Wasserfall, B Gischt) neu. Dauert auf vier Kernen gut eine halbe Minute.
set -e; cd "$(dirname "$0")"; T=$(mktemp -d)
gcc -O3 -march=native -ffast-math -fopenmp kulisse.c -lm -o "$T/kulisse" && "$T/kulisse" 4096 1536 "$T/c.ppm" "$T/d.ppm"
python3 - "$T" <<'P'
import sys
from PIL import Image
t = sys.argv[1]; o = '../../src/data/'
Image.open(t + '/c.ppm').save(o + 'kulisse.webp', quality=80, method=6)
Image.open(t + '/d.ppm').resize((1024, 384), Image.LANCZOS).save(o + 'kulisse-daten.webp', quality=82, method=6)
P
